import { useState, useMemo } from "react";
import { Link, useNavigate } from "react-router";
import type { Route } from "./+types/checkout";
import { MainLayout } from "~/components/layout";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Separator } from "~/components/ui/separator";
import { Badge } from "~/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { CheckoutMap } from "~/components/features";
import {
  MapPin,
  Package,
  Truck,
  Storefront,
  SpinnerGap,
  CreditCard,
  CheckCircle,
  WarningCircle,
  LockSimple,
  ShieldCheck,
  FileText,
  Wallet,
} from "@phosphor-icons/react";
import { makeAbsoluteUrl } from "~/lib/url.server";
import { getBrandLogoUrl, getBrandStoreName } from "~/lib/brand";
import { getSession , getTokenFromSession } from "~/lib/session.server";
import { StripeProvider, PaymentForm } from "~/components/stripe";
import { useStripe, useElements } from "@stripe/react-stripe-js";
import { NorthCheckoutProvider, NorthCheckoutSection } from "~/components/north";
import { toast } from "sonner";
import { format } from "date-fns";
import { apiFetch } from "~/lib/api-client";
import { cn, meaningfulOptions } from "~/lib/utils";
import { createApiClient, getAccount, getMe, getSalesOrder, getStripeIntents } from "~/lib/rest/api.server";
import { type JsonBody } from "~/lib/json";

export function meta({ data }: Route.MetaArgs) {
  const order = data?.order;
  const displayNumber = order?.formattedNumber || order?.number || order?.id?.slice(0, 8);
  const orderType = order?.isDraft ? "Quote" : "Order";
  const storeName = data?.account?.name;
  // With no order there is no number to print, and interpolating one anyway
  // put "Order undefined" in the browser tab. A settled link lands here.
  const subject = order ? `${orderType} ${displayNumber}` : null;
  const title = [subject ? `Checkout - ${subject}` : "Checkout", storeName]
    .filter(Boolean)
    .join(" | ");
  return [
    { title },
    { name: "description", content: "Complete your order payment" },
  ];
}

export async function loader({ params, request }: Route.LoaderArgs) {
  // Note: This route is publicly accessible for shared payment links
  // The order is fetched without requiring authentication
  const session = await getSession(request);
  const token = await getTokenFromSession(request);
  
  const paramValue = params.number;
  const orderNumber = parseInt(paramValue, 10);
  const isNumeric = !isNaN(orderNumber) && String(orderNumber) === paramValue;
  const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(paramValue);

  try {
    // Create an unauthenticated client for public access to the order
    // This ensures the checkout page works regardless of who is logged in
    const publicClient = await createApiClient(request, { anonymous: true });
    
    // Create an authenticated client for user-specific data (if logged in)
    const authClient = token ? await createApiClient(request) : null;

    // Fetch account info (branding, Stripe settings) - try authenticated first, fall back to public
    const accountClient = authClient || publicClient;
    const accountResult = await getAccount(accountClient);
    
    if (accountResult.error) {
      console.error("[Order Checkout] Failed to fetch account:", accountResult.error.message);
      // Continue without account data - it's not critical
    }

    // The order: the signed-in shopper's own, or the one the payment link's
    // access token (?t=) opens, whoever is signed in. The REST API opens an
    // order for nobody else.
    const orderClient = authClient || publicClient;
    const orderAccessToken = new URL(request.url).searchParams.get("t");
    const orderResult = await getSalesOrder(orderClient, { id: paramValue });

    let order: any = null;
    let orderError: string | null = null;
    
    if (orderResult.error) {
      orderError = orderResult.error.message;
      console.error("[Order Checkout] Order error:", orderResult.error);
    }
    
    order = orderResult.data || null;

    if (!order) {
      console.error("[Order Checkout] Order not found. Error:", orderError);
      // A legacy payment link carries only the order id, and the API closes
      // the id the moment the balance is settled. For that visitor, render
      // the page's own not-found state (which explains the settled case)
      // instead of throwing to the error boundary.
      if (!session?.token && !orderAccessToken) {
        return {
          account: {
            name: getBrandStoreName(),
            logoUrl: getBrandLogoUrl(),
            stripeConnectedAccountId: accountResult.data?.stripeConnectedAccountId,
            stripePublishableKey: accountResult.data?.stripePublishableKey,
            northPaymentMethodId: accountResult.data?.northPaymentMethodId,
            storefrontPaymentProvider: accountResult.data?.storefrontPaymentProvider,
          },
          user: null,
          isAuthenticated: false,
          customer: null,
          order: null,
          stripeIntents: null,
          stripeError: null,
          orderAccessToken: null,
          apiError: undefined,
        };
      }
      throw new Response(orderError || "Order not found", { status: 404 });
    }

    // Process line item image URLs
    if (order?.lineItems) {
      order.lineItems = order.lineItems.map((item: any) => ({
        ...item,
        variant: item.variant ? {
          ...item.variant,
          mainPhoto: item.variant.mainPhoto ? {
            ...item.variant.mainPhoto,
            thumbUrl: makeAbsoluteUrl(item.variant.mainPhoto.thumbUrl),
            url: makeAbsoluteUrl(item.variant.mainPhoto.url),
          } : null,
        } : item.variant,
      }));
    }

    // Fetch Stripe intents for the order — but only when Stripe is actually
    // this storefront's card processor.
    //
    // Asking is not free: the resolver opens a REAL PaymentIntent. On a North
    // storefront it then sits Incomplete forever, because the shopper pays
    // through North's hosted fields and nothing ever confirms it. Two or three
    // piled up per render of this page, on every order, in a Stripe dashboard
    // that should see no traffic at all.
    //
    // Mirrors the server's Account#storefront_stripe_enabled? exactly — anything
    // but "north" — so the two stay in step, including the blank "auto" setting.
    const stripeIsCheckoutProcessor =
      accountResult.data?.storefrontPaymentProvider !== "north";
    const stripeResult = stripeIsCheckoutProcessor
      ? await getStripeIntents(orderClient, { id: order.id })
      : { data: null, error: null };
    
    let stripeIntents = null;
    let stripeError = null;

    if (stripeResult.error) {
      stripeError = stripeResult.error.message;
      console.error("Stripe intents error:", stripeResult.error);
    } else {
      stripeIntents = stripeResult.data || null;
    }

    // When logged in, fetch the customer's saved cards so they can pay with a
    // card-on-file. Public/guest visitors skip this (no vault to draw from).
    let customer = null;
    if (authClient) {
      const meResult = await getMe(authClient);
      customer = meResult.data?.customer || null;
    }

    return {
      account: {
        name: getBrandStoreName(),
        logoUrl: getBrandLogoUrl(),
        stripeConnectedAccountId: accountResult.data?.stripeConnectedAccountId,
        stripePublishableKey: accountResult.data?.stripePublishableKey,
        northPaymentMethodId: accountResult.data?.northPaymentMethodId,
        storefrontPaymentProvider: accountResult.data?.storefrontPaymentProvider,
      },
      user: session?.user || null,
      isAuthenticated: !!session?.token,
      customer,
      order,
      stripeIntents,
      stripeError,
      // Passed on by the page to every payment call, to the Stripe return URL
      // and to the status page, so a visitor who is not signed in keeps access.
      orderAccessToken,
      apiError: orderResult.error || undefined,
    };
  } catch (error: any) {
    console.error("[Order Checkout] Loader error:", error);
    if (error instanceof Response) throw error;
    throw new Response(error?.message || "Failed to load checkout", { status: 500 });
  }
}

// Stripe Payment Form wrapper
function StripePaymentSection({
  isSubmitting,
  orderTotal,
  customerEmail,
  accountName,
  error,
  onError,
  orderAccessToken,
}: {
  isSubmitting: boolean;
  orderTotal: number;
  customerEmail?: string;
  accountName?: string;
  error: string | null;
  onError: (error: string | null) => void;
  orderAccessToken?: string | null;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [isProcessing, setIsProcessing] = useState(false);

  const handleStripePayment = async () => {
    if (!stripe || !elements) {
      onError("Payment system not ready. Please try again.");
      return;
    }

    setIsProcessing(true);
    onError(null);
    const { error: stripeError } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}/stripe/redirect${accessQuery(orderAccessToken)}`,
      },
    });

    if (stripeError) {
      onError(stripeError.message || "Payment failed. Please try again.");
    }
    setIsProcessing(false);
  };

  const disabled = isSubmitting || isProcessing || !stripe || !elements;

  return (
    <div className="space-y-4">
      {error && (
        <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20">
          <div className="flex items-start gap-3">
            <WarningCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" weight="fill" />
            <p className="text-sm text-destructive">{error}</p>
          </div>
        </div>
      )}
      <PaymentForm className="mb-4" customerEmail={customerEmail} accountName={accountName} />
      <Button
        onClick={handleStripePayment}
        disabled={disabled}
        size="lg"
        className="w-full"
      >
        {isSubmitting || isProcessing ? (
          <>
            <SpinnerGap className="mr-2 h-4 w-4 animate-spin" />
            Processing...
          </>
        ) : (
          <>
            <CreditCard className="mr-2 h-4 w-4" />
            Pay ${orderTotal.toFixed(2)}
          </>
        )}
      </Button>

      {/* Trust Signals */}
      <div className="flex flex-col items-center gap-3 pt-2">
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <LockSimple className="h-3.5 w-3.5" />
            <span>SSL Encrypted</span>
          </div>
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Secure Checkout</span>
          </div>
        </div>
        <div className="flex items-center gap-2 opacity-80">
          <svg className="h-6 w-auto" viewBox="0 0 38 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect width="38" height="24" rx="4" fill="#1A1F36" />
            <path d="M14.8 15.2L16.2 8.8H18L16.6 15.2H14.8ZM12.4 8.8L10.7 13.1L10.4 11.9L10.4 11.9L9.6 9.4C9.6 9.4 9.5 8.8 8.7 8.8H6.1L6 8.9C6 8.9 6.9 9.1 8 9.7L9.5 15.2H11.4L14.3 8.8H12.4ZM26.2 15.2H28L26.4 8.8H24.9C24.3 8.8 24.1 9.3 24.1 9.3L21.3 15.2H23.2L23.6 14.1H25.9L26.2 15.2ZM24.1 12.6L25.1 10.1L25.6 12.6H24.1ZM22.4 10.8L22.7 9.2C22.7 9.2 21.9 8.8 21 8.8C20.1 8.8 18.3 9.2 18.3 10.8C18.3 12.3 20.4 12.3 20.4 13.1C20.4 13.9 18.5 13.7 17.7 13.1L17.4 14.8C17.4 14.8 18.2 15.3 19.4 15.3C20.6 15.3 22.4 14.6 22.4 13.1C22.4 11.6 20.3 11.4 20.3 10.7C20.3 10 21.8 10.1 22.4 10.8Z" fill="white" />
          </svg>
          <svg className="h-6 w-auto" viewBox="0 0 38 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect width="38" height="24" rx="4" fill="#252525" />
            <circle cx="15" cy="12" r="5" fill="#EB001B" />
            <circle cx="23" cy="12" r="5" fill="#F79E1B" />
            <path d="M19 8.5C20.1 9.4 20.8 10.6 20.8 12C20.8 13.4 20.1 14.6 19 15.5C17.9 14.6 17.2 13.4 17.2 12C17.2 10.6 17.9 9.4 19 8.5Z" fill="#FF5F00" />
          </svg>
          <svg className="h-6 w-auto" viewBox="0 0 38 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect width="38" height="24" rx="4" fill="#016FD0" />
            <path d="M19 17.5L16.5 10H14L12 17.5H14L14.5 15.5H17L17.5 17.5H19ZM15 14L16 10.5L17 14H15ZM22 17.5L24.5 10H27L24 17.5H22ZM28 17.5V10H30V17.5H28ZM32 14C32 11.8 30.8 10 28.5 10H26V11.5H28C29.5 11.5 30.5 12.5 30.5 14C30.5 15.5 29.5 16.5 28 16.5H26V18H28.5C30.8 18 32 16.2 32 14Z" fill="white" />
          </svg>
        </div>
      </div>
    </div>
  );
}

/** `?t=<order access token>`, or nothing when the shopper opened their own order. */
function accessQuery(orderAccessToken?: string | null) {
  return orderAccessToken ? `?t=${encodeURIComponent(orderAccessToken)}` : "";
}

/**
 * The status page URL after a successful payment. `payment=success` tells the
 * status page the payment went through, which matters for an id-only payment
 * link: a card payment settles the balance, the API then closes the id, and
 * the status page must confirm the payment instead of reporting the order
 * missing. The link's `?t=` keeps riding along when there is one.
 */
function paidStatusUrl(orderId: string, orderAccessToken?: string | null) {
  const params = new URLSearchParams({ payment: "success" });
  if (orderAccessToken) params.set("t", orderAccessToken);
  return `/orders/${orderId}/status?${params.toString()}`;
}

function formatDate(dateString: string | undefined) {
  if (!dateString) return null;
  try {
    return format(new Date(dateString), "MMMM d, yyyy 'at' h:mm a");
  } catch {
    return null;
  }
}

export default function OrderCheckout({ loaderData, params }: Route.ComponentProps) {
  const { account, user, isAuthenticated, customer, order, stripeIntents, stripeError, orderAccessToken } = loaderData;
  const navigate = useNavigate();
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"credit_card" | "credit_terms">("credit_card");
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  if (!order) {
    return (
      <MainLayout>
        <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-8">
          <Card className="border-border bg-card">
            <CardContent className="flex flex-col items-center justify-center py-6">
              <div className="rounded-full bg-muted p-6 mb-6">
                <Package className="h-12 w-12 text-muted-foreground" />
              </div>
              <h2 className="text-xl font-medium mb-2">
                {isAuthenticated ? "Order not found" : "This link has expired"}
              </h2>
              <p className="text-muted-foreground text-center max-w-md mb-6">
                {isAuthenticated
                  ? "The order you're looking for doesn't exist or you don't have permission to view it."
                  : "This link can't open the order anymore. If the order has been paid in full it is settled, and a settled order's link stops working. Ask the store for a new link if you need to view it."}
              </p>
              <Button asChild>
                {isAuthenticated ? (
                  <Link to="/orders">View All Orders</Link>
                ) : (
                  <Link to="/products">Continue Shopping</Link>
                )}
              </Button>
            </CardContent>
          </Card>
        </div>
      </MainLayout>
    );
  }

  const displayNumber = order?.formattedNumber || order?.number || order?.id?.slice(0, 8);
  const orderType = order?.isDraft ? "Quote" : "Order";
  const createdDate = formatDate(order?.createdAt);
  const lineItems = order?.lineItems || [];
  
  const orderTotal = parseFloat(order?.total || 0);
  // `??`, never `||`. balanceDue is a Float on the wire, so an order that owes
  // nothing arrives as 0 — falsy — and `||` throws it away for the full total.
  // That is what re-opened the payment form on a quote already paid in full and
  // offered to charge the card a second time.
  const balanceDue = parseFloat(order?.balanceDue ?? order?.total ?? 0);
  const hasPaymentIntent = stripeIntents?.paymentIntentClientSecret && 
                           stripeIntents?.customerSessionClientSecret;

  // Use user's email if authenticated, otherwise use order customer email
  const customerEmail = user?.email || order?.customer?.email;

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(amount);
  };

  // Credit terms calculation from the order's customer data
  const availableCredit = order?.customer?.availableCredit ?? 0;
  const hasCreditTerms = order?.customer?.creditTerms !== null && order?.customer?.creditTerms !== undefined && availableCredit > 0;
  const creditTermsOnHold = order?.customer?.creditTerms?.onHold ?? false;
  const insufficientCredit = availableCredit < balanceDue;
  const canUseCreditTerms = hasCreditTerms && !creditTermsOnHold && !insufficientCredit;

  // Handle placing order with credit terms
  const handlePlaceOrderWithTerms = async () => {
    setIsSubmitting(true);
    setPaymentError(null);
    try {
      const response = await apiFetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          intent: "placeDraftOrder",
          orderId: order.id,
          payWithTerms: true,
          orderAccessToken,
        }),
      });

      if (!response.ok) {
        const error = await response.json<JsonBody>();
        throw new Error(error.error || "Failed to place order");
      }

      const data = await response.json<JsonBody>();

      toast.success("Order placed successfully!", {
        description: `Order ${data.salesOrder?.formattedNumber || data.salesOrder?.number} has been created`,
      });

      // Navigate to order status page (public access, no authentication required)
      const orderId = data.salesOrder?.id || order.id;
      navigate(paidStatusUrl(orderId, orderAccessToken), {
        state: { orderId, paymentSuccess: true }
      });
    } catch (error: any) {
      console.error("Failed to place order:", error);
      setPaymentError(error.message || "Failed to place order");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Pay this existing order with North Embedded Checkout. North charged the
  // card in the browser (checkout.submit()); we pass the session token as
  // cardToken so the server verifies it and records the payment. Throws on
  // failure so the North section surfaces the error inline.
  const handleNorthPay = async ({
    sessionToken,
    savePaymentData,
    customerPaymentMethodId,
  }: {
    sessionToken?: string;
    savePaymentData?: boolean;
    customerPaymentMethodId?: string;
  }) => {
    if (!account?.northPaymentMethodId) {
      throw new Error("Checkout isn't ready yet. Please try again.");
    }
    setIsSubmitting(true);
    try {
      const response = await apiFetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          intent: "placeOrderNorth",
          salesOrderId: order.id,
          paymentMethodId: account.northPaymentMethodId,
          cardToken: sessionToken ?? null,
          customerPaymentMethodId: customerPaymentMethodId ?? null,
          savePaymentData: savePaymentData ?? false,
          orderAccessToken,
        }),
      });

      const data = await response.json<JsonBody>();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Payment could not be completed");
      }

      toast.success("Payment successful!", {
        description: `Order ${data.salesOrder?.formattedNumber || data.salesOrder?.number} has been paid`,
      });
      const paidId = data.salesOrder?.id || order.id;
      navigate(paidStatusUrl(paidId, orderAccessToken), { state: { orderId: paidId, paymentSuccess: true } });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Build map locations for CheckoutMap component
  const mapLocations = useMemo(() => {
    if (order.destinationType === "ship" && order.destinationAddress) {
      return [{
        latitude: order.destinationAddress.latitude,
        longitude: order.destinationAddress.longitude,
        name: order.destinationAddress.name || order.destinationAddress.firstName || "Shipping Address",
        address: {
          address1: order.destinationAddress.address1,
          address2: order.destinationAddress.address2,
          city: order.destinationAddress.city,
          state: order.destinationAddress.state,
          zipCode: order.destinationAddress.zipCode,
          countryCode: order.destinationAddress.countryCode,
        },
      }];
    } else if (order.destinationType !== "ship" && order.location) {
      return [{
        latitude: order.location.address?.latitude,
        longitude: order.location.address?.longitude,
        name: order.location.name || "Pickup Location",
        address: {
          address1: order.location.address?.address1,
          address2: order.location.address?.address2,
          city: order.location.address?.city,
          state: order.location.address?.state,
          zipCode: order.location.address?.zipCode,
          countryCode: order.location.address?.countryCode,
        },
      }];
    }
    return [];
  }, [order]);

  return (
    <MainLayout hideFooter>
      <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-3 lg:py-4 overflow-x-hidden">
        {/* Header. mb-3 sits inside the container's own p-4, so the gap above
            the title (from the site header) and the gap below the created-date
            (to the first card) read the same at every width. */}
        <div className="mb-3">
          <div className="flex items-center gap-3 mb-1.5">
            {/* h-5: sized to the text-xl title. */}
            <FileText className="h-5 w-5 text-primary" />
            {/* Explicit size: a bare <h1> inherits app.css's global text-4xl
                font-extrabold, which is what made this one several times the
                size of its siblings.

                text-xl/none, NOT text-xl: the default leading puts half its
                extra space ABOVE the cap height, so with equal padding top and
                bottom the gap over the title still read deeper than the one
                under the created-date. leading-none binds the box to the
                glyphs, which is what makes the two actually look equal. Same
                reason the CardTitles on this page use text-xl/none. */}
            <h1 className="lg:text-xl/none text-lg font-semibold tracking-tight">
              Checkout {orderType} {displayNumber}
            </h1>
          </div>
          {createdDate && (
            <p className="text-muted-foreground mt-2">Created {createdDate}</p>
          )}
        </div>

        {/* min-w-0 on the grid AND on both columns, same as routes/checkout.tsx.
            Grid items default to min-width:auto, so they refuse to shrink below
            their content's intrinsic minimum — one wide descendant (the map, a
            long unbroken address) pushes the column past the viewport. The
            wrapper's overflow-x-hidden then clips instead of scrolling, which
            is why the cards looked sliced off on the right rather than sliding.
            min-w-0 lets them shrink to the column. */}
        <div className="grid gap-4 lg:grid-cols-3 min-w-0">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-4 min-w-0">
            {/* Pickup Details Card. A link that carries only the order id gets
                the API's reduced payable summary, which has no destination at
                all, so there is nothing to draw here. */}
            {(order.destinationType || order.destinationAddress || order.location) && (
            <Card className="border-border bg-card shadow-sm gap-3 py-4">
              {/* No pb-*: Card is `flex flex-col gap-6`, so the 24px between this
                  header and CardContent is already there. A pb-5 here stacked on
                  top of it, which is what made the heading float above the map. */}
              <CardHeader className="flex flex-row items-center justify-between px-4">
                <CardTitle className="text-xl font-display font-semibold">
                  {order.destinationType === "ship" ? "Shipping details" : "Pickup details"}
                </CardTitle>
                {order.destinationType === "ship" ? (
                  <Badge 
                    variant="outline" 
                    className="text-xs font-semibold tracking-wider border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20 px-3 py-1"
                  >
                    <div className="flex items-center gap-1.5">
                      <Truck className="h-3.5 w-3.5" weight="fill" />
                      <span>SHIPPING</span>
                    </div>
                  </Badge>
                ) : (
                  <Badge 
                    variant="outline" 
                    className="text-xs font-semibold tracking-wider border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20 px-3 py-1"
                  >
                    <div className="flex items-center gap-1.5">
                      <Storefront className="h-3.5 w-3.5" weight="fill" />
                      <span>PICKUP</span>
                    </div>
                  </Badge>
                )}
              </CardHeader>
              <CardContent className="space-y-4 px-4">
                {/* Map - Always show for consistent UI, CheckoutMap handles geocoding.
                    Unwrapped: the pt-2 spacer it used to sit in added 8px on top of
                    the header gap, and CardContent's space-y-4 covers the rhythm. */}
                <CheckoutMap
                  locations={mapLocations}
                  fulfillmentType={order.destinationType === "ship" ? "ship" : "pick_up"}
                  className="h-52 sm:h-64 rounded-xl shadow-sm"
                />

                {/* Address Card */}
                <div className="flex items-start gap-3 p-4 rounded-lg bg-emerald-500/10 border-2 border-emerald-500/30 shadow-sm">
                  <div className="h-10 w-10 rounded-full bg-emerald-500/20 flex items-center justify-center shrink-0 border border-emerald-500/30">
                    <MapPin className="h-5 w-5 text-emerald-700 dark:text-emerald-400" weight="fill" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-base">
                      {order.destinationType === "ship" 
                        ? order.destinationAddress?.name || order.destinationAddress?.firstName
                        : order.location?.name}
                    </p>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      {order.destinationType === "ship" && order.destinationAddress
                        ? [
                            order.destinationAddress.address1,
                            order.destinationAddress.address2,
                            order.destinationAddress.city,
                            order.destinationAddress.state,
                            order.destinationAddress.zipCode,
                          ].filter(Boolean).join(", ")
                        : order.location?.address
                          ? [
                              order.location.address.address1,
                              order.location.address.address2,
                              order.location.address.city,
                              order.location.address.state,
                              order.location.address.zipCode,
                            ].filter(Boolean).join(", ")
                          : null}
                    </p>
                  </div>
                  <div className="flex items-center justify-center">
                    <div className="h-6 w-6 rounded-full bg-emerald-500 flex items-center justify-center">
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-white">
                        <polyline points="20 6 9 17 4 12"></polyline>
                      </svg>
                    </div>
                  </div>
                </div>

                {/* Shipping Method */}
                {order.shippingDescription && (
                  <div className="flex items-start gap-3 p-4 rounded-lg bg-emerald-500/10 border-2 border-emerald-500/30 shadow-sm">
                    <div className="h-10 w-10 rounded-full bg-emerald-500/20 flex items-center justify-center shrink-0 border border-emerald-500/30">
                      <Truck className="h-5 w-5 text-emerald-700 dark:text-emerald-400" weight="fill" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-base">Shipping Method</p>
                      <p className="text-sm text-muted-foreground mt-0.5">{order.shippingDescription}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(parseFloat(order.totalShipping || 0))}
                      </div>
                      <div className="h-6 w-6 rounded-full bg-emerald-500 flex items-center justify-center">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-white">
                          <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
            )}

            {/* Payment Section */}
            <Card className="border-border bg-card shadow-sm gap-3 py-4">
              {/* No pb-*: see the pickup header above — Card's gap-6 already
                  separates this from the payment options. */}
              <CardHeader className="gap-0 px-4">
                <CardTitle className="text-xl font-display font-semibold">Payment</CardTitle>
              </CardHeader>
              <CardContent className="px-4">
                {/* Inline error display for credit terms */}
                {paymentError && paymentMethod === "credit_terms" && (
                  <div className="mb-4 p-4 rounded-xl bg-destructive/10 border border-destructive/20">
                    <div className="flex items-start gap-3">
                      <WarningCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" weight="fill" />
                      <p className="text-sm text-destructive">{paymentError}</p>
                    </div>
                  </div>
                )}

                {balanceDue <= 0 ? (
                  <div className="p-6 rounded-xl bg-green-500/10 border border-green-500/20 text-center">
                    <CheckCircle className="h-12 w-12 text-green-700 dark:text-green-400 mx-auto mb-3" weight="fill" />
                    <p className="font-semibold text-lg text-green-700 dark:text-green-400">Already Paid</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      This order has already been paid in full.
                    </p>
                  </div>
                ) : stripeError ? (
                  <div className="p-6 rounded-xl bg-destructive/10 border border-destructive/20">
                    <div className="flex items-start gap-3">
                      <WarningCircle className="h-6 w-6 text-destructive shrink-0 mt-0.5" weight="fill" />
                      <div>
                        <p className="font-semibold text-destructive">Payment Unavailable</p>
                        <p className="text-sm text-muted-foreground mt-1">
                          Unable to load payment options. Please try again later or contact support.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {/* Payment Method Options */}
                    <div className="space-y-4">
                      {/* Credit Card Option */}
                      <div className="space-y-3">
                        <button
                          onClick={() => {
                            setPaymentMethod("credit_card");
                            setPaymentError(null);
                          }}
                          className={`w-full flex items-center gap-4 p-4 rounded-xl border-2 text-left transition-all duration-200 ${
                            paymentMethod === "credit_card"
                              ? "border-primary bg-primary/5 shadow-md ring-1 ring-primary/20"
                              : "border-border hover:border-primary/40 hover:bg-accent/30 hover:shadow-sm"
                          }`}
                        >
                          <div className={`h-12 w-12 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200 ${
                            paymentMethod === "credit_card"
                              ? "bg-primary text-primary-foreground shadow-sm"
                              : "bg-muted text-muted-foreground"
                          }`}>
                            <CreditCard className="h-6 w-6" weight="fill" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-base">Credit Card</p>
                            {/* mt-0: same global-p fix as the Credit Terms
                                option below — the two sit adjacent and must
                                share the same line spacing. */}
                            <p className="mt-0 text-sm text-muted-foreground">Pay securely with your card</p>
                          </div>
                          {paymentMethod === "credit_card" && (
                            <div className="h-7 w-7 rounded-full bg-primary flex items-center justify-center shadow-sm">
                              <CheckCircle className="h-4 w-4 text-primary-foreground" weight="fill" />
                            </div>
                          )}
                        </button>

                        {/* North Embedded Checkout (when the account uses North) */}
                        {paymentMethod === "credit_card" && account?.storefrontPaymentProvider !== "stripe" && account?.northPaymentMethodId && (
                          <div className="animate-in slide-in-from-top-2 duration-300">
                            <div className="rounded-xl border-2 border-border bg-background overflow-hidden">
                              <div className="p-5">
                                <NorthCheckoutProvider>
                                  <NorthCheckoutSection
                                    salesOrderId={order.id}
                                    paymentMethodId={account.northPaymentMethodId}
                                    orderTotal={balanceDue}
                                    isSubmitting={isSubmitting}
                                    canSaveCard={!!customer}
                                    savedCards={(customer?.customerPaymentMethods || []).filter(
                                      (pm: any) => pm.paymentMethodType === "North"
                                    )}
                                    error={paymentError}
                                    onError={setPaymentError}
                                    onPay={handleNorthPay}
                                    orderAccessToken={orderAccessToken}
                                  />
                                </NorthCheckoutProvider>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Credit Card Payment Form - Nested below the option (Stripe accounts) */}
                        {paymentMethod === "credit_card" && account?.storefrontPaymentProvider !== "north" && !account?.northPaymentMethodId && hasPaymentIntent && account?.stripeConnectedAccountId && account?.stripePublishableKey && (
                          <div className="animate-in slide-in-from-top-2 duration-300">
                            <div className="rounded-xl border-2 border-border bg-background overflow-hidden">
                              <div className="p-5 space-y-5">
                                <StripeProvider
                                  clientSecret={stripeIntents.paymentIntentClientSecret}
                                  stripeConnectedAccountId={account.stripeConnectedAccountId}
                                  stripePublishableKey={account.stripePublishableKey}
                                >
                                  <StripePaymentSection
                                    isSubmitting={isSubmitting}
                                    orderTotal={balanceDue}
                                    customerEmail={customerEmail}
                                    accountName={account.name}
                                    error={paymentError}
                                    onError={setPaymentError}
                                    orderAccessToken={orderAccessToken}
                                  />
                                </StripeProvider>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Credit Terms Option */}
                      {hasCreditTerms && (
                        <div className="space-y-3">
                          <button
                            onClick={() => canUseCreditTerms && setPaymentMethod("credit_terms")}
                            disabled={!canUseCreditTerms}
                            className={`w-full flex items-start gap-4 p-5 rounded-xl border-2 text-left transition-all duration-200 ${
                              paymentMethod === "credit_terms"
                                ? "border-primary bg-primary/5 shadow-md ring-1 ring-primary/20"
                                : "border-border"
                            } ${
                              !canUseCreditTerms
                                ? "opacity-50 cursor-not-allowed bg-muted/50"
                                : "hover:border-primary/40 hover:bg-accent/30 hover:shadow-sm"
                            }`}
                          >
                            <div className={`h-12 w-12 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200 ${
                              paymentMethod === "credit_terms"
                                ? "bg-primary text-primary-foreground shadow-sm"
                                : "bg-muted text-muted-foreground"
                            }`}>
                              <Wallet className="h-6 w-6" weight="fill" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-base">Credit Terms</p>
                              {/* mt-0: not a first child, so the global
                                  "p:not(:first-child) { mt-6 }" rule pushed this
                                  24px off its heading. */}
                              <p className="mt-0 text-sm text-muted-foreground">
                                Available Balance: {formatCurrency(availableCredit)}
                              </p>
                              {creditTermsOnHold && (
                                <p className="text-sm text-destructive flex items-center gap-1.5 mt-2">
                                  <WarningCircle className="h-4 w-4" weight="fill" />
                                  Your credit terms are on hold
                                </p>
                              )}
                              {insufficientCredit && !creditTermsOnHold && (
                                <p className="text-sm text-destructive flex items-center gap-1.5 mt-2">
                                  <WarningCircle className="h-4 w-4" weight="fill" />
                                  Insufficient credit for this order
                                </p>
                              )}
                            </div>
                            {paymentMethod === "credit_terms" && (
                              <div className="h-7 w-7 rounded-full bg-primary flex items-center justify-center shadow-sm">
                                <CheckCircle className="h-4 w-4 text-primary-foreground" weight="fill" />
                              </div>
                            )}
                          </button>

                          {/* Credit Terms Payment Form - Nested below the option */}
                          {paymentMethod === "credit_terms" && canUseCreditTerms && (
                            <div className="animate-in slide-in-from-top-2 duration-300">
                              <div className="rounded-xl border-2 border-primary/30 bg-gradient-to-br from-primary/10 via-primary/5 to-background p-6 shadow-sm">
                                <div className="flex items-center gap-3 mb-4">
                                  <div className="h-10 w-10 rounded-xl bg-primary/20 flex items-center justify-center">
                                    <Wallet className="h-5 w-5 text-primary" weight="fill" />
                                  </div>
                                  <div>
                                    <p className="font-semibold text-base">Payment on Terms</p>
                                    <p className="text-xs text-muted-foreground">Deferred payment</p>
                                  </div>
                                </div>
                                <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
                                  Your order will be placed with deferred payment terms. Available credit:{" "}
                                  <span className="font-semibold text-foreground ml-1">{formatCurrency(availableCredit)}</span>
                                </p>
                                <Button
                                  onClick={() => setIsConfirmModalOpen(true)}
                                  disabled={isSubmitting || !canUseCreditTerms}
                                  size="lg"
                                  className="w-full h-12 text-base font-semibold shadow-md hover:shadow-lg transition-all"
                                >
                                  {isSubmitting ? (
                                    <>
                                      <SpinnerGap className="mr-2 h-5 w-5 animate-spin" />
                                      Placing Order...
                                    </>
                                  ) : (
                                    <>
                                      <CheckCircle className="mr-2 h-5 w-5" weight="fill" />
                                      Place Order - {formatCurrency(balanceDue)}
                                    </>
                                  )}
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Order Summary Sidebar */}
          <div className="lg:col-span-1 min-w-0">
            <Card className="border-border bg-card shadow-lg sticky top-6 gap-3 py-4">
              {/* Matches the same card in routes/checkout.tsx. No pb-*, no rule:
                  Card's own gap spaces header from content, and a pb-* stacks on
                  top of it. The full-bleed border-b that used to be here is what
                  left the big empty band under the heading — no other card header
                  on this page has one, and the Separator under the item list
                  already divides the card, so the two read as a double rule.
                  grid-rows-[auto]: this header has only a title, so the default
                  grid-rows-[auto_auto] left an empty second row whose gap still
                  counted underneath it. */}
              <CardHeader className="grid-rows-[auto] px-4">
                <CardTitle className="lg:text-xl/none text-lg font-display font-semibold">Order Summary</CardTitle>
              </CardHeader>
              {/* No pt-*: Card's gap-3 already spaces header from content.
                  space-y-3 is the summary's single spacing value — see the
                  same card in routes/checkout.tsx. */}
              <CardContent className="space-y-3 px-4">
                {/* Order Items. The reduced payable summary of an id-only
                    payment link carries no line items: the section is left
                    out rather than drawn empty. */}
                {lineItems.length > 0 && (
                <>
                {/* -mt-2 and the row's padding match routes/checkout.tsx: the
                    row's own vertical padding supplies the gap under the
                    heading, and no horizontal padding keeps the thumbnail flush
                    with the card's content edge.

                    The list scrolls only when it has more rows than fit, and a
                    fade marks the cut so a clipped row reads as "more below"
                    rather than as a broken card. Five rows is what max-h-80
                    holds at this row height: change one and change the other. */}
                <div className="relative -mt-2">
                <div className={cn(
                  // divide-y, not a gap: a hairline between rows separates
                  // them without adding height, and the first row keeps sitting
                  // tight under the heading.
                  "space-y-0 divide-y divide-border/60 overflow-y-auto scrollbar-thin p-1 -mx-1 mb-0",
                  lineItems.length > 5 && "max-h-80",
                )}>
                  {lineItems.map((item: any) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 text-sm py-1.5 rounded-lg transition-all"
                    >
                      <div className="h-12 w-12 rounded-lg bg-muted flex items-center justify-center overflow-hidden shrink-0 border border-border">
                        {item.variant?.mainPhoto?.thumbUrl ? (
                          <img
                            src={item.variant.mainPhoto.thumbUrl}
                            alt={item.variant?.product?.title || item.sku}
                            className="h-full w-full object-contain p-0.5"
                          />
                        ) : (
                          <Package className="h-5 w-5 text-muted-foreground/50" />
                        )}
                      </div>
                      {/* Name on its own line across the full width, then
                          quantity and line total facing each other beneath it.
                          The price sits inside this column rather than beside
                          it, so the name can run the whole way to the right
                          edge and the two numbers share one baseline. */}
                      <div className="flex-1 min-w-0">
                        <p
                          className="truncate font-semibold text-sm leading-tight"
                          title={item.variant?.product?.title || item.description || item.sku}
                        >
                          {item.variant?.product?.title || item.description || item.sku}
                        </p>
                        {/* The chosen option, under the name as the cart and
                            the order details print it: two variants of one
                            product are otherwise two identical rows at
                            different prices. */}
                        {(() => {
                          const itemOptions = meaningfulOptions(
                            item.variant?.options ?? item.options,
                            item.variant?.sku || item.sku,
                          );
                          if (itemOptions.length === 0) return null;
                          const optionText = itemOptions.join(" / ");
                          return (
                            <p
                              className="mt-0.5 truncate text-xs leading-tight text-muted-foreground"
                              title={optionText}
                            >
                              {optionText}
                            </p>
                          );
                        })()}
                        <div className="mt-0.5 flex items-baseline justify-between gap-3">
                          {/* The unit price rides beside the quantity, as the
                              order details print it. */}
                          <p className="mt-0 min-w-0 truncate text-xs leading-tight text-muted-foreground">
                            Qty: {item.quantity}
                            {item.quantity > 1 && item.unitPrice != null && (
                              <span className="tabular-nums">
                                {" × "}
                                {formatCurrency(parseFloat(item.unitPrice))}
                              </span>
                            )}
                          </p>
                          <p className="mt-0 shrink-0 font-bold text-sm leading-tight tabular-nums">
                            {formatCurrency(
                              item.totalPrice 
                                ? parseFloat(item.totalPrice) 
                                : (parseFloat(item.unitPrice || 0) * (item.quantity || 1))
                            )}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                {lineItems.length > 5 && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 rounded-b-lg bg-gradient-to-t from-card to-transparent" />
                )}
                </div>

                <Separator />
                </>
                )}

                {/* Totals. space-y-3 matches CardContent's gap so every gap in
                    the summary — rule to Subtotal, row to row, Tax to rule,
                    rule to the Total box — is the same 12px. See the same
                    block in routes/checkout.tsx. */}
                <div className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">
                      Subtotal{lineItems.length > 0 && <> ({lineItems.length} items)</>}
                    </span>
                    {/* The reduced summary has no subtotal; totalLineItems is
                        the same figure under the name the summary carries. */}
                    <span>{formatCurrency(parseFloat(order.subtotal ?? order.totalLineItems ?? 0))}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Shipping</span>
                    <span>{formatCurrency(parseFloat(order.totalShipping || 0))}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">
                      Tax {order.taxesIncluded && "(included)"}
                    </span>
                    <span>{formatCurrency(parseFloat(order.totalTax || 0))}</span>
                  </div>
                  {parseFloat(order.totalPayments || 0) > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Payments</span>
                      <span className="text-green-700 dark:text-green-400">
                        -{formatCurrency(parseFloat(order.totalPayments || 0))}
                      </span>
                    </div>
                  )}
                </div>

                <Separator />

                {/* Total */}
                <div className="flex justify-between items-center p-4 rounded-xl bg-primary/5 border border-primary/20">
                  <span className="font-bold text-lg">Total</span>
                  {/* text-foreground, not text-primary: matches routes/checkout.tsx,
                      where the figure reads as the card's strongest text rather
                      than as an accent-coloured link. */}
                  <span className="text-2xl font-bold text-foreground">
                    {formatCurrency(orderTotal)}
                  </span>
                </div>

                {/* Shown whenever payments have moved the balance off the order
                    total, settled ones included — otherwise the panel subtracts
                    Payments from Total and still prints the total. */}
                {balanceDue !== orderTotal && (
                  <div className={`flex justify-between items-center p-3 rounded-lg border ${
                    balanceDue > 0
                      ? "bg-amber-500/10 border-amber-500/20"
                      : "bg-green-500/10 border-green-500/20"
                  }`}>
                    <span className={`font-semibold text-sm ${
                      balanceDue > 0 ? "text-amber-700 dark:text-amber-300" : "text-green-700 dark:text-green-400"
                    }`}>
                      Balance Due
                    </span>
                    <span className={`text-lg font-bold ${
                      balanceDue > 0 ? "text-amber-700 dark:text-amber-300" : "text-green-700 dark:text-green-400"
                    }`}>
                      {formatCurrency(balanceDue)}
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Order Confirmation Modal */}
      <Dialog open={isConfirmModalOpen} onOpenChange={setIsConfirmModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-display">Confirm Your Order</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Please review your order details before proceeding.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="flex items-center justify-between p-4 rounded-lg bg-accent/50">
              <span className="text-muted-foreground">Order Total</span>
              <span className="text-xl font-bold text-primary">{formatCurrency(balanceDue)}</span>
            </div>
            
            <div className="flex items-center gap-3 p-4 rounded-lg bg-primary/5 border border-primary/20">
              <div className="h-10 w-10 rounded-lg bg-primary/20 flex items-center justify-center shrink-0">
                <Wallet className="h-5 w-5 text-primary" weight="fill" />
              </div>
              <div>
                <p className="font-semibold text-sm">Payment on Terms</p>
                <p className="text-xs text-muted-foreground">
                  Available credit: {formatCurrency(availableCredit)}
                </p>
              </div>
            </div>
            
            <p className="text-sm text-muted-foreground text-center">
              By confirming, your order will be placed with deferred payment terms.
            </p>
          </div>

          <DialogFooter className="gap-3 sm:gap-3">
            <Button
              variant="outline"
              onClick={() => setIsConfirmModalOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              onClick={() => {
                setIsConfirmModalOpen(false);
                handlePlaceOrderWithTerms();
              }}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <SpinnerGap className="mr-2 h-4 w-4 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <CheckCircle className="mr-2 h-4 w-4" weight="fill" />
                  Confirm Order
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
