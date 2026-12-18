import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router";
import type { Route } from "./+types/checkout";
import { MainLayout } from "~/components/layout";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Separator } from "~/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Badge } from "~/components/ui/badge";
import { Skeleton } from "~/components/ui/skeleton";
import {
  ArrowLeft,
  Check,
  MapPin,
  Package,
  Truck,
  SpinnerGap,
  ShoppingCart,
  CreditCard,
  CheckCircle,
  Wallet,
  WarningCircle,
  LockSimple,
  ShieldCheck,
} from "@phosphor-icons/react";
import { makeAbsoluteUrl } from "~/lib/url.server";
import { getBrandLogoUrl, getBrandStoreName } from "~/lib/brand";
import { useCart } from "~/components/providers";
import { useCartStore } from "~/lib/stores";
import { useCartActions } from "~/lib/hooks";
import { toast } from "sonner";
import { apiFetch } from "~/lib/api-client";
import type { Address, FulfillmentType, Location } from "~/lib/types";
import { cn, meaningfulOptions } from "~/lib/utils";
import { StripeProvider, PaymentForm, ExpressCheckout } from "~/components/stripe";
import { useStripe, useElements } from "@stripe/react-stripe-js";
import { NorthCheckoutProvider, NorthCheckoutSection } from "~/components/north";
import { getSession , getTokenFromSession } from "~/lib/session.server";
import { redirect } from "react-router";
import { CheckoutMap, FulfillmentSelector } from "~/components/features";
import { getBrandName } from "~/lib/seo/brand";
import { createApiClient, getAccount, getCart, getCheckoutOptions, getMe } from "~/lib/rest/api.server";
import { type JsonBody } from "~/lib/json";

export function meta({ matches }: Route.MetaArgs) {
  const brand = getBrandName(matches);
  return [
    { title: `Checkout | ${brand}` },
    { name: "description", content: "Complete your order" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  // Check authentication on server side
  const session = await getSession(request);

  if (!session?.user) {
    // Redirect to login if not authenticated
    throw redirect("/login?redirect=/checkout");
  }

  const token = await getTokenFromSession(request);
  const client = await createApiClient(request);

  try {
    // Fetch all data in parallel
    const [accountResult, meResult, checkoutOptionsResult, cartResult] = await Promise.all([
      getAccount(client),
      getMe(client),
      getCheckoutOptions(client),
      getCart(client),
    ]);

    const criticalError =
      accountResult.error ||
      meResult.error ||
      checkoutOptionsResult.error ||
      cartResult.error;

    const cart = cartResult.data;
    const accountLocations =
      (accountResult.data?.locations || [])
        .filter(Boolean)
        .map((location: any) => ({
          id: location.id,
          name: location.name,
          // GET /storefront does not carry pickup enablement; treat undefined as
          // enabled and let checkoutOptions refine this after cart sync completes.
          pickUpCartEnabled: location.pickUpCartEnabled ?? true,
          address: location.address || undefined,
        }));

    if (cart?.lineItems) {
      for (const item of cart.lineItems) {
        if (item.variant?.mainPhoto) {
          item.variant.mainPhoto.thumbUrl = makeAbsoluteUrl(item.variant.mainPhoto.thumbUrl);
          item.variant.mainPhoto.url = makeAbsoluteUrl(item.variant.mainPhoto.url);
        }
      }
    }

    return {
      user: session.user,
      account: {
        name: getBrandStoreName(),
        logoUrl: getBrandLogoUrl(),
        stripeConnectedAccountId: accountResult.data?.stripeConnectedAccountId,
        stripePublishableKey: accountResult.data?.stripePublishableKey,
        northPaymentMethodId: accountResult.data?.northPaymentMethodId,
        storefrontPaymentProvider: accountResult.data?.storefrontPaymentProvider,
      },
      accountShippingEnabled: accountResult.data?.shippingEnabled ?? true,
      customer: meResult.data?.customer,
      accountLocations,
      checkoutOptions: checkoutOptionsResult.data,
      cart,
      apiError: criticalError || undefined,
    };
  } catch (error) {
    console.error("Loader error:", error);
    return {
      user: session.user,
      account: null,
      accountShippingEnabled: true,
      customer: null,
      accountLocations: [],
      checkoutOptions: null,
      cart: null,
    };
  }
}

// Types for checkout data
interface CheckoutLocation {
  id: string;
  name: string;
  pickUpCartEnabled?: boolean;
  address?: Address;
}

interface ShippingRate {
  id: string;
  description?: string;
  price: number;
}

interface CreditTerms {
  id: string;
  limit?: number;
  onHold?: boolean;
  term?: string;
}

interface CheckoutCustomer {
  id: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phoneNumber?: string;
  addresses?: Address[];
  availableCredit?: number;
  creditTerms?: CreditTerms | null;
  customerPaymentMethods?: Array<{
    id: string;
    name?: string | null;
    label?: string | null;
    last4?: string | null;
    accttype?: string | null;
    expiry?: string | null;
    paymentMethodType?: string | null;
  }>;
}

interface CartLineItem {
  id: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  variant: {
    id: string;
    sku?: string;
    canBeShipped?: boolean;
    product?: { title?: string };
    mainPhoto?: { thumbUrl?: string; url?: string };
    options?: string[];
  };
}

// A cart line as the signed-out client keeps it, before a server cart exists.
interface LocalCartItem {
  variantId: string;
  name: string;
  price: number;
  quantity: number;
  imageUrl?: string | null;
}

// Union type for cart items (server vs client)
type DisplayCartItem = CartLineItem | LocalCartItem;

interface CheckoutCart {
  id: string;
  totalItems: number;
  subtotal: number;
  lineItems?: CartLineItem[];
}

interface SalesOrder {
  id: string;
  subtotal?: number;
  totalTax?: number;
  totalShipping?: number;
  total?: number;
}

type PaymentMethod = "credit_card" | "credit_terms";

// No need for section status indicator in the new design

// Stripe Payment Form wrapper - needs to be inside Elements provider
function StripePaymentSection({
  isSubmitting,
  orderTotal,
  customerEmail,
  error,
  onError,
}: {
  isSubmitting: boolean;
  orderTotal: number;
  customerEmail?: string;
  error: string | null;
  onError: (error: string | null) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [isProcessing, setIsProcessing] = useState(false);
  const [isPaymentComplete, setIsPaymentComplete] = useState(false);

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
        return_url: `${window.location.origin}/stripe/redirect`,
      },
    });

    // Only reached if there's an error (success redirects away)
    if (stripeError) {
      onError(stripeError.message || "Payment failed. Please try again.");
    }
    setIsProcessing(false);
  };

  const disabled = isSubmitting || isProcessing || !stripe || !elements || !isPaymentComplete;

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
      <PaymentForm
        className="mb-4"
        customerEmail={customerEmail}
        onChange={(event) => setIsPaymentComplete(event.complete)}
      />
      <Button
        onClick={handleStripePayment}
        disabled={disabled}
        size="lg"
        className="w-full disabled:cursor-not-allowed"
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

// Express Checkout wrapper - displays Apple Pay, Google Pay buttons
function ExpressCheckoutWrapper({
  onError,
}: {
  onError: (error: string | null) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [isAvailable, setIsAvailable] = useState(false);

  const handleExpressReady = () => {
    // Check if any express checkout buttons will be displayed
    setIsAvailable(true);
  };

  const handleExpressConfirm = async () => {
    if (!stripe || !elements) {
      onError("Payment system not ready. Please try again.");
      return;
    }

    onError(null);
    const { error } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}/stripe/redirect`,
      },
    });

    if (error) {
      onError(error.message || "Payment failed. Please try again.");
    }
  };

  return (
    <div className={cn("space-y-4", !isAvailable && "hidden")}>
      <p className="text-sm text-muted-foreground text-center">Express checkout</p>
      <ExpressCheckout onReady={handleExpressReady} />
      <div className="relative">
        <Separator />
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-background px-3 text-xs text-muted-foreground">
          or continue below
        </span>
      </div>
    </div>
  );
}

export default function Checkout({ loaderData }: Route.ComponentProps) {
  const {
    account,
    accountShippingEnabled,
    user,
    customer: loaderCustomer,
    accountLocations: loaderAccountLocations,
    checkoutOptions: loaderCheckoutOptions,
    cart: loaderCart,
  } = loaderData;
  const navigate = useNavigate();
  const { items, isEmpty, isLoading: isCartLoading } = useCart();
  const { clearCartItems } = useCartActions();

  // Get fulfillment preferences from cart store (synced across pages)
  const {
    fulfillmentType: cartFulfillmentType,
    selectedShippingAddressId: cartShippingAddressId,
    setFulfillmentType: setCartFulfillmentType,
    setSelectedShippingAddressId: setCartShippingAddressId,
  } = useCartStore();

  // State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUpdatingCart, setIsUpdatingCart] = useState(false);
  const [isFetchingShippingRates, setIsFetchingShippingRates] = useState(false);

  // Checkout data - initialize from loader
  const [customer, setCustomer] = useState<CheckoutCustomer | null>(loaderCustomer);
  const [locations, setLocations] = useState<CheckoutLocation[]>(
    loaderCheckoutOptions?.locations?.length
      ? loaderCheckoutOptions.locations
      : loaderAccountLocations || []
  );
  const [shippingRates, setShippingRates] = useState<ShippingRate[]>([]);
  const [shippingEnabled, setShippingEnabled] = useState(accountShippingEnabled && (loaderCheckoutOptions?.shippingEnabled ?? true));
  const [shippingRateErrors, setShippingRateErrors] = useState<string[]>([]);
  const [serverCart, setServerCart] = useState<CheckoutCart | null>(loaderCart);
  const [salesOrder, setSalesOrder] = useState<SalesOrder | null>(null);

  // Stripe secrets
  const [paymentIntentClientSecret, setPaymentIntentClientSecret] =
    useState<string>("");
  const [customerSessionClientSecret, setCustomerSessionClientSecret] =
    useState<string>("");

  // Selected options - initialize from cart store preferences
  const [fulfillmentType, setFulfillmentType] =
    useState<FulfillmentType>(cartFulfillmentType || "pick_up");
  const [selectedLocationId, setSelectedLocationId] = useState<string>("");
  const [selectedAddressId, setSelectedAddressId] = useState<string>(cartShippingAddressId || "");
  const [selectedShippingRateId, setSelectedShippingRateId] =
    useState<string>("");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("credit_card");

  // Confirmation modal state
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);

  // Payment error state - inline error display
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Track unshippable items highlight (shown when attempting to switch to shipping)
  const [showUnshippableHighlight, setShowUnshippableHighlight] = useState(false);

  // Prevent race conditions in concurrent updateCart requests
  const updateCartRequestIdRef = useRef(0);
  const updateCartAbortRef = useRef<AbortController | null>(null);

  // Prevent race conditions in concurrent fetchShippingRates requests
  const fetchRatesRequestIdRef = useRef(0);
  const fetchRatesAbortRef = useRef<AbortController | null>(null);

  // Items that cannot be shipped (from client cart store which has canBeShipped)
  const unshippableItems = useMemo(
    () => items.filter((item) => item.canBeShipped === false && item.availability !== 'out_of_stock'),
    [items]
  );
  const unshippableProductNames = useMemo(
    () => unshippableItems.map((item) => item.name),
    [unshippableItems]
  );
  const unshippableVariantIds = useMemo(
    () => new Set(unshippableItems.map((item) => item.variantId)),
    [unshippableItems]
  );

  // The lines the Order Summary draws. Named once so the list, its scroll cap
  // and the fade that marks the cut all read the same source.
  const summaryItems = (serverCart?.lineItems || items) as any[];

  // Clear highlight when all unshippable items are removed
  useEffect(() => {
    if (unshippableItems.length === 0) {
      setShowUnshippableHighlight(false);
    }
  }, [unshippableItems]);

  // Derived values
  const orderTotal =
    salesOrder?.total ||
    serverCart?.subtotal ||
    items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const availableCredit = customer?.availableCredit ?? 0;
  const hasCreditTerms =
    customer?.creditTerms !== null && customer?.creditTerms !== undefined && availableCredit > 0;
  const creditTermsOnHold = customer?.creditTerms?.onHold ?? false;
  const insufficientCredit = availableCredit < orderTotal;
  const canUseCreditTerms =
    hasCreditTerms && !creditTermsOnHold && !insufficientCredit;

  // Section completion status
  const isFulfillmentComplete = useMemo(() => {
    if (fulfillmentType === "pick_up") {
      return !!selectedLocationId;
    }
    return !!selectedAddressId && !!selectedShippingRateId;
  }, [fulfillmentType, selectedLocationId, selectedAddressId, selectedShippingRateId]);

  const isPaymentReady = useMemo(() => {
    return (
      isFulfillmentComplete &&
      ((paymentMethod === "credit_card" && !!paymentIntentClientSecret) ||
        paymentMethod === "credit_terms")
    );
  }, [isFulfillmentComplete, paymentMethod, paymentIntentClientSecret]);

  // Sync loader data to state when it changes (handles re-navigation after failed payment).
  // Intentionally does NOT set shippingRates or shippingRateErrors here because the loader
  // fetches checkout options without a destination address, returning generic rates.
  // Address-specific rates are fetched exclusively via fetchShippingRates.
  useEffect(() => {
    if (loaderCheckoutOptions?.locations?.length) {
      setLocations(loaderCheckoutOptions.locations);
    } else {
      setLocations(loaderAccountLocations || []);
    }
    setShippingEnabled(accountShippingEnabled && (loaderCheckoutOptions?.shippingEnabled ?? true));

    if (loaderCustomer) {
      setCustomer(loaderCustomer);
    }
    if (loaderCart) {
      setServerCart(loaderCart);
    }
    // Reset payment state so it's freshly created for new checkout session
    setPaymentIntentClientSecret("");
    setCustomerSessionClientSecret("");
    setSalesOrder(null);
    setPaymentError(null);
  }, [loaderCheckoutOptions, loaderCustomer, loaderCart, loaderAccountLocations, accountShippingEnabled]);

  // Validate selectedAddressId against actual customer addresses.
  // Clears stale address IDs (e.g., from Zustand persistence) that no longer
  // exist in the customer's address list, preventing phantom selections that
  // would trigger shipping rate fetches for non-existent addresses.
  // Only runs when the address list itself changes (load/refetch), NOT when
  // selectedAddressId changes — programmatic address selections are intentional
  // and the address may not yet be in the list during add-address flows.
  useEffect(() => {
    if (selectedAddressId && customer?.addresses) {
      const addressExists = customer.addresses.some(a => a.id === selectedAddressId);
      const isOptimisticAddress = optimisticAddressRef.current?.id === selectedAddressId;
      if (!addressExists && !isOptimisticAddress) {
        setSelectedAddressId("");
        setSelectedShippingRateId("");
        setShippingRates([]);
        setShippingRateErrors([]);
        setSalesOrder(null);
        setPaymentIntentClientSecret("");
        setCustomerSessionClientSecret("");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer?.addresses]);

  // Validate selectedLocationId against available pickup locations.
  // Clears stale IDs (persisted from prior sessions/accounts) so checkout
  // can auto-select a valid pickup location when fresh data arrives.
  useEffect(() => {
    if (!selectedLocationId) return;
    const locationExists = locations.some(
      (location) => location.id === selectedLocationId && location.pickUpCartEnabled !== false
    );
    if (!locationExists) {
      setSelectedLocationId("");
      setSalesOrder(null);
      setPaymentIntentClientSecret("");
      setCustomerSessionClientSecret("");
    }
  }, [selectedLocationId, locations]);

  // Initialize defaults on mount only. Uses a ref to ensure this runs once —
  // re-running on cartShippingAddressId changes would overwrite programmatic
  // address selections (e.g., after creating a new address) with stale loader data.
  const hasInitializedRef = useRef(false);
  useEffect(() => {
    if (hasInitializedRef.current) return;
    hasInitializedRef.current = true;

    // Set default location based on fulfillment type
    if (cartFulfillmentType === "pick_up" || !cartFulfillmentType) {
      const initialLocations = (loaderCheckoutOptions?.locations?.length
        ? loaderCheckoutOptions.locations
        : loaderAccountLocations) || [];

      if (initialLocations.length > 0) {
        const initialPickupLocations = initialLocations.filter(
          (l: CheckoutLocation) => l.pickUpCartEnabled !== false
        );
        if (initialPickupLocations.length > 0 && !selectedLocationId) {
          setSelectedLocationId(initialPickupLocations[0].id);
        }
      }
    }

    // Set default address and fetch address-specific shipping rates for shipping
    if (cartFulfillmentType === "ship") {
      const customerAddresses = loaderCustomer?.addresses || [];
      // Validate the stored address still exists before using it
      const validStoredAddress = cartShippingAddressId
        ? customerAddresses.some((a: Address) => a.id === cartShippingAddressId)
        : false;
      const addressId = validStoredAddress
        ? cartShippingAddressId
        : (customerAddresses.length ? customerAddresses[0].id : null);

      if (addressId) {
        setSelectedAddressId(addressId);
        fetchShippingRates(addressId).then((rates) => {
          if (rates && rates.length > 0) {
            setSelectedShippingRateId(rates[0].id);
          }
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaderCheckoutOptions, loaderAccountLocations, loaderCustomer, cartFulfillmentType, cartShippingAddressId]);

  // Update cart on server when options change (real-time totals).
  // Uses AbortController + request counter to prevent race conditions:
  // concurrent calls could return out of order, causing a stale
  // PaymentIntent client secret to be used for payment.
  const updateCartOnServer = useCallback(async () => {
    // Wait until cart sync finishes after login/signup redirect.
    // Otherwise updateCart can run against an empty server cart and never
    // regenerate Stripe client secrets until a manual refresh.
    if (isCartLoading) return;
    if (fulfillmentType === "pick_up" && !selectedLocationId) return;
    if (fulfillmentType === "ship" && (!selectedAddressId || !selectedShippingRateId)) return;

    updateCartAbortRef.current?.abort();
    const abortController = new AbortController();
    updateCartAbortRef.current = abortController;
    const requestId = ++updateCartRequestIdRef.current;

    setIsUpdatingCart(true);
    try {
      const response = await apiFetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        signal: abortController.signal,
        body: JSON.stringify({
          intent: "updateCart",
          destinationType: fulfillmentType,
          locationId: fulfillmentType === "pick_up" ? selectedLocationId : null,
          destinationAddressId:
            fulfillmentType === "ship" ? selectedAddressId : null,
          shippingRateId:
            fulfillmentType === "ship" ? selectedShippingRateId : null,
        }),
      });

      if (requestId !== updateCartRequestIdRef.current) return;

      if (!response.ok) {
        const error = await response.json<JsonBody>();
        throw new Error(error.error || "Failed to update cart");
      }

      const data = await response.json<JsonBody>();
      setServerCart(prev => prev ? { ...prev, ...data.cart } : data.cart);
      setSalesOrder(data.salesOrder);
      setPaymentIntentClientSecret(data.paymentIntentClientSecret || "");
      setCustomerSessionClientSecret(data.customerSessionClientSecret || "");

      return true;
    } catch (error: any) {
      if (error.name === "AbortError") return;
      if (requestId !== updateCartRequestIdRef.current) return;
      console.error("Failed to update cart:", error);
      return false;
    } finally {
      if (requestId === updateCartRequestIdRef.current) {
        setIsUpdatingCart(false);
      }
    }
  }, [fulfillmentType, selectedLocationId, selectedAddressId, selectedShippingRateId, isCartLoading]);

  // Auto-update cart when fulfillment options change
  useEffect(() => {
    const timer = setTimeout(() => {
      updateCartOnServer();
    }, 300); // Debounce

    return () => clearTimeout(timer);
  }, [fulfillmentType, selectedLocationId, selectedAddressId, selectedShippingRateId, isCartLoading]);

  // Update customer state from server, preserving any optimistically added address
  // that the server response may not yet include (eventual consistency).
  const setCustomerFromServer = useCallback((serverCustomer: CheckoutCustomer) => {
    const optimistic = optimisticAddressRef.current;
    if (optimistic) {
      const serverHasAddress = serverCustomer.addresses?.some(a => a.id === optimistic.id);
      if (serverHasAddress) {
        // Server caught up — clear the optimistic ref
        optimisticAddressRef.current = null;
        setCustomer(serverCustomer);
      } else {
        // Server doesn't have the address yet — merge it in
        setCustomer({
          ...serverCustomer,
          addresses: [...(serverCustomer.addresses || []), optimistic],
        });
      }
    } else {
      setCustomer(serverCustomer);
    }
  }, []);

  // Refetch customer data (addresses) after adding a new one.
  // Intentionally does NOT update shipping rates/errors — those are managed
  // exclusively by fetchShippingRates to avoid race conditions where a stale
  // refetchAddresses response overwrites correct rate data.
  const refetchAddresses = useCallback(async () => {
    try {
      const response = await apiFetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          intent: "getCheckoutData",
          includeCart: false,
        }),
      });

      if (!response.ok) {
        console.error("Failed to refetch checkout data");
        return;
      }

      const data = await response.json<JsonBody>();

      if (data.me?.customer) {
        setCustomerFromServer(data.me.customer);
      }

      if (data.checkoutOptions) {
        setLocations(data.checkoutOptions.locations || []);
        setShippingEnabled(accountShippingEnabled && (data.checkoutOptions.shippingEnabled ?? true));
      }
    } catch (error) {
      console.error("Error refetching checkout data:", error);
    }
  }, [setCustomerFromServer, accountShippingEnabled]);

  // Fetch address-specific shipping rates with race condition protection
  const fetchShippingRates = useCallback(async (addressId: string) => {
    fetchRatesAbortRef.current?.abort();
    const abortController = new AbortController();
    fetchRatesAbortRef.current = abortController;
    const requestId = ++fetchRatesRequestIdRef.current;

    setIsFetchingShippingRates(true);
    try {
      const response = await apiFetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        signal: abortController.signal,
        body: JSON.stringify({
          intent: "getCheckoutData",
          destinationAddressId: addressId,
        }),
      });

      if (requestId !== fetchRatesRequestIdRef.current) return null;
      if (!response.ok) return null;
      const data = await response.json<JsonBody>();

      if (data.me?.customer) {
        setCustomerFromServer(data.me.customer);
      }
      if (data.checkoutOptions) {
        setLocations(data.checkoutOptions.locations || []);
        const newRates: ShippingRate[] = data.checkoutOptions.shippingRates || [];
        setShippingRates(newRates);
        setShippingEnabled(accountShippingEnabled && (data.checkoutOptions.shippingEnabled ?? true));
        setShippingRateErrors(data.checkoutOptions.shippingRateErrors || []);
        return newRates;
      }
    } catch (error: any) {
      if (error.name === "AbortError") return null;
      if (requestId !== fetchRatesRequestIdRef.current) return null;
      console.error("Error fetching shipping rates:", error);
      setShippingRateErrors(["Failed to load shipping rates. Please try again."]);
    } finally {
      if (requestId === fetchRatesRequestIdRef.current) {
        setIsFetchingShippingRates(false);
      }
    }
    return null;
  }, [setCustomerFromServer, accountShippingEnabled]);

  // Place order with credit terms (Save as Draft moved to cart.tsx)
  const handlePlaceOrderWithTerms = async () => {
    setIsSubmitting(true);
    setPaymentError(null);
    try {
      // Ensure cart is updated before placing order
      const cartUpdated = await updateCartOnServer();
      if (!cartUpdated) {
        setPaymentError("Failed to prepare checkout. Please try again.");
        setIsSubmitting(false);
        return;
      }

      const response = await apiFetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          intent: "placeOrder",
          payWithTerms: true,
        }),
      });

      if (!response.ok) {
        const error = await response.json<JsonBody>();
        throw new Error(error.error || "Failed to place order");
      }

      const data = await response.json<JsonBody>();

      clearCartItems();

      toast.success("Order placed successfully!", {
        description: `Order ${data.salesOrder?.formattedNumber || data.salesOrder?.number} has been created`,
      });

      // Navigate to order status page (public access)
      navigate(`/orders/${data.salesOrder?.id}/status`, {
        state: { orderId: data.salesOrder?.id, paymentSuccess: true }
      });
    } catch (error: any) {
      console.error("Failed to place order:", error);
      setPaymentError(error.message || "Failed to place order");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Place order paid by North Embedded Checkout. North already charged the card
  // in the browser (checkout.submit()); we pass the session token as cardToken
  // so the server verifies the session (PaymentMethods::North#create_transaction)
  // and promotes the draft to an order on approval. Throws on failure so the
  // North section can surface the error inline.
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
          // Persisted draft / shared link only; omitted for cart checkout so
          // the server materializes the draft from the cart.
          ...(salesOrder?.id ? { salesOrderId: salesOrder.id } : {}),
          paymentMethodId: account.northPaymentMethodId,
          // New card → session token; saved card → customerPaymentMethodId.
          cardToken: sessionToken ?? null,
          customerPaymentMethodId: customerPaymentMethodId ?? null,
          savePaymentData: savePaymentData ?? false,
        }),
      });

      const data = await response.json<JsonBody>();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Payment could not be completed");
      }

      clearCartItems();
      toast.success("Order placed successfully!", {
        description: `Order ${data.salesOrder?.formattedNumber || data.salesOrder?.number} has been created`,
      });
      navigate(`/orders/${data.salesOrder?.id}/status`, {
        state: { orderId: data.salesOrder?.id, paymentSuccess: true },
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle fulfillment type change
  const handleFulfillmentTypeChange = (type: FulfillmentType) => {
    // Prevent switching to shipping mode when unshippable items exist
    if (type === "ship" && unshippableItems.length > 0) {
      const count = unshippableItems.length;
      const suffix = count > 1 ? "s" : "";
      toast.error(`${count} item${suffix} cannot be shipped`, {
        description: `Please remove ${count === 1 ? "this item" : "these items"} from your cart to continue with shipping.`,
        duration: 5000,
      });
      // Show highlight on unshippable items (persists until items are removed)
      setShowUnshippableHighlight(true);
      // Prevent mode switch
      return;
    }

    // Clear highlight when switching to pickup
    if (type === "pick_up") {
      setShowUnshippableHighlight(false);
    }

    setFulfillmentType(type);
    setCartFulfillmentType(type);
    setSalesOrder(null);
    setPaymentIntentClientSecret("");
    setCustomerSessionClientSecret("");

    if (type === "pick_up") {
      setSelectedShippingRateId("");
      setShippingRates([]);
      setShippingRateErrors([]);
      if (!selectedLocationId && pickupLocations.length > 0) {
        setSelectedLocationId(pickupLocations[0].id);
      }
    } else if (type === "ship") {
      setSelectedShippingRateId("");
      setShippingRates([]);
      setShippingRateErrors([]);
      const addressId = selectedAddressId || (customer?.addresses?.length ? customer.addresses[0].id : "");
      if (addressId) {
        if (!selectedAddressId) {
          setSelectedAddressId(addressId);
        }
        fetchShippingRates(addressId).then((rates) => {
          if (rates && rates.length > 0) {
            setSelectedShippingRateId(rates[0].id);
          }
        });
      }
    }
  };

  // Handle address change
  const handleShippingAddressChange = (addressId: string) => {
    setSelectedAddressId(addressId);
    setCartShippingAddressId(addressId);
    // Clear stale rates and reset state for new address
    setSelectedShippingRateId("");
    setShippingRates([]);
    setShippingRateErrors([]);
    setSalesOrder(null);
    setPaymentIntentClientSecret("");
    setCustomerSessionClientSecret("");

    // Fetch shipping rates for the new address
    fetchShippingRates(addressId).then((rates) => {
      if (rates && rates.length > 0) {
        setSelectedShippingRateId(rates[0].id);
      }
    });
  };

  // Track optimistically added addresses so server responses don't overwrite them.
  // Cleared once a server response (fetchShippingRates/refetchAddresses) confirms the address.
  const optimisticAddressRef = useRef<Address | null>(null);

  // Handle newly created address — optimistically inject into customer state
  // and select it in the same render batch so the UI updates immediately.
  const handleAddressCreated = (newAddress: Address) => {
    // Store the address so setCustomer calls from server responses preserve it
    // and the validation effect doesn't clear the selection.
    optimisticAddressRef.current = newAddress;
    // Optimistically add the new address to the customer's address list
    setCustomer(prev => {
      if (!prev) return prev;
      const alreadyExists = prev.addresses?.some(a => a.id === newAddress.id);
      if (alreadyExists) return prev;
      return {
        ...prev,
        addresses: [...(prev.addresses || []), newAddress],
      };
    });
    // Select the new address (triggers shipping rates + cart update)
    handleShippingAddressChange(newAddress.id!);
  };

  // Get selected location
  const selectedLocation = locations.find((l) => l.id === selectedLocationId);
  const selectedAddress = customer?.addresses?.find(
    (a) => a.id === selectedAddressId
  );

  // All locations and pickup-enabled locations
  const pickupLocations = locations.filter((l) => l.pickUpCartEnabled !== false);
  const unavailableLocations = locations.filter((l) => l.pickUpCartEnabled === false);

  // Ensure pickup has a selected location whenever locations become available.
  // This handles signup/login transitions where checkoutOptions may be temporarily
  // empty on first paint and filled shortly after cart sync completes.
  useEffect(() => {
    if (fulfillmentType !== "pick_up") return;
    if (selectedLocationId) return;
    if (pickupLocations.length === 0) return;
    setSelectedLocationId(pickupLocations[0].id);
  }, [fulfillmentType, selectedLocationId, pickupLocations]);

  // Force fulfillment type to pickup when shipping is disabled for this account.
  // This runs after pickupLocations is defined so handleFulfillmentTypeChange can
  // properly default selectedLocationId to the first pickup location.
  useEffect(() => {
    if (!shippingEnabled && fulfillmentType === "ship") {
      handleFulfillmentTypeChange("pick_up");
    }
  }, [shippingEnabled, fulfillmentType, handleFulfillmentTypeChange]);

  // Convert location to proper format for FulfillmentSelector
  const pickupLocationForSelector: Location | null = selectedLocation
    ? {
      id: selectedLocation.id,
      name: selectedLocation.name,
      address: selectedLocation.address || undefined,
    }
    : null;

  // Map data for CheckoutMap - always compute based on fulfillment type
  const mapLocations = useMemo(() => {
    // Helper: only include a location if it has plausible coordinates
    const hasValidCoords = (addr?: { latitude?: string | number | null; longitude?: string | number | null }) => {
      if (!addr) return false;
      const lat = parseFloat(String(addr.latitude ?? ""));
      const lng = parseFloat(String(addr.longitude ?? ""));
      return isFinite(lat) && isFinite(lng) && !(lat === 0 && lng === 0);
    };

    if (fulfillmentType === "pick_up") {
      // For pickup, use selected location's address
      if (selectedLocation?.address && hasValidCoords(selectedLocation.address)) {
        return [
          {
            latitude: selectedLocation.address.latitude,
            longitude: selectedLocation.address.longitude,
            name: selectedLocation.name,
            address: selectedLocation.address,
          },
        ];
      }
      // Fallback: first pickup location with valid coordinates
      const fallback = pickupLocations.find((l) => hasValidCoords(l.address));
      if (fallback?.address) {
        return [
          {
            latitude: fallback.address.latitude,
            longitude: fallback.address.longitude,
            name: fallback.name,
            address: fallback.address,
          },
        ];
      }
    } else if (fulfillmentType === "ship") {
      // Always pass the address so the map can geocode when lat/lng are missing
      if (selectedAddress) {
        return [
          {
            latitude: selectedAddress.latitude,
            longitude: selectedAddress.longitude,
            name: selectedAddress.name || `${selectedAddress.address1}, ${selectedAddress.city}`,
            address: selectedAddress,
          },
        ];
      }
    }
    return [];
  }, [fulfillmentType, selectedLocation, selectedAddress, pickupLocations]);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(amount);
  };

  if (isEmpty && !serverCart?.lineItems?.length) {
    return (
      <MainLayout hideFooter>
        <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-16">
          <Card className="max-w-md mx-auto border-border bg-card">
            <CardContent className="flex flex-col items-center justify-center py-12">
              <div className="rounded-full bg-muted p-6 mb-6">
                <ShoppingCart className="h-12 w-12 text-muted-foreground" />
              </div>
              <h2 className="text-xl font-medium mb-2">
                Your cart is empty
              </h2>
              <p className="text-muted-foreground text-center max-w-md mb-6">
                Add some products to your cart before checking out.
              </p>
              <Button asChild>
                <Link to="/products">
                  Browse Products
                  <Package className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout hideFooter>
      <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-3 lg:py-4 overflow-x-hidden">
        {/* Header. One flat mb-3 at every width: the gap below the heading
            stays inside the same 12/16px scale the container padding and the
            card grid use, so the block never reads deeper at the bottom than
            the page does at the top. */}
        <div className="mb-3">
          {/* mb-1.5: the measured gap is bigger than the margin, because the
              heading's line box parks half-leading above the word. Spacing is
              in the same family as the PDP and order detail back controls. */}
          <Link
            to="/cart"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-1.5 group"
          >
            <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
            <span>Back to Cart</span>
          </Link>
          <h3 className="lg:text-2xl text-xl font-semibold tracking-tight">Checkout</h3>
        </div>

        <div className="grid gap-4 lg:grid-cols-3 min-w-0">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-4 min-w-0">

            {/* Section 1: Fulfillment Type Selector */}
            <Card className="border-border bg-card shadow-sm hover:shadow-md transition-shadow py-4">
              <CardContent className="space-y-5 px-4">
                {/* Fulfillment Selector Component */}
                <FulfillmentSelector
                  fulfillmentType={fulfillmentType}
                  onFulfillmentTypeChange={handleFulfillmentTypeChange}
                  pickupLocation={pickupLocationForSelector}
                  selectedShippingAddress={selectedAddress}
                  shippingAddresses={customer?.addresses || []}
                  onShippingAddressChange={handleShippingAddressChange}
                  isAuthenticated={!!user}
                  showAddAddress={true}
                  refetchAddresses={refetchAddresses}
                  onAddressCreated={handleAddressCreated}
                  pickupAvailable={pickupLocations.length > 0}
                  shippingEnabled={shippingEnabled}
                />

                {/* Map - Always show for consistent UI in both modes */}
                {/* No pt-*: CardContent's space-y-5 already puts 20px between the
                    selector and the map, so pt-2 stacked another 8px on top of
                    it and left a 28px band under the pickup address line. */}
                <div className="min-w-0 overflow-hidden">
                  <CheckoutMap
                    locations={mapLocations}
                    fulfillmentType={fulfillmentType as "pick_up" | "ship"}
                    className="h-52 sm:h-64 rounded-xl shadow-sm overflow-hidden"
                  />
                </div>
              </CardContent>
            </Card>


            {/* Shipping: No address available */}
            {fulfillmentType === "ship" && !selectedAddressId && (
              <Card className="border-dashed border-border bg-muted/20 shadow-sm">
                {/* No pt-6: Card already supplies py-6, so adding it here made
                    the top inset 48px against 24px at the bottom. */}
                <CardContent>
                  <div className="flex flex-col items-center text-center py-4">
                    <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-3">
                      <MapPin className="h-6 w-6 text-muted-foreground" />
                    </div>
                    {/* mt-0 on both: neither <p> is a first child, so the global
                        "p:not(:first-child) { mt-6 }" rule in app.css was adding
                        24px above each one, pushing the heading off its icon and
                        the description off its heading. */}
                    <p className="mt-0 font-semibold text-base mb-1">Shipping address required</p>
                    <p className="mt-0 text-sm text-muted-foreground max-w-sm">
                      Add a shipping address above to view available delivery options and proceed with payment.
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Section 3: Shipping Method - Loading State */}
            {fulfillmentType === "ship" && selectedAddressId && isFetchingShippingRates && (
              <Card className="border-border bg-card shadow-sm">
                {/* No pb-*, no space-y-*, leading-5 on the description: see the
                    Payment card header below. text-xl/none, not text-xl: see
                    the title on the loaded card below. */}
                <CardHeader>
                  <CardTitle className="lg:text-xl/none text-lg font-display font-semibold">Shipping Method</CardTitle>
                  <p className="mt-0 text-sm leading-5 text-muted-foreground">
                    Calculating shipping rates...
                  </p>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <Skeleton className="h-16 w-full rounded-xl" />
                    <Skeleton className="h-16 w-full rounded-xl" />
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Section 3: Shipping Method Selection */}
            {fulfillmentType === "ship" && selectedAddressId && !isFetchingShippingRates && shippingRates.length > 0 && (
              <Card className="border-border bg-card shadow-sm hover:shadow-md transition-shadow">
                {/* No pb-*, no space-y-*, leading-5 on the description: see the
                    Payment card header below.

                    text-xl/none, NOT text-xl: CardTitle's own leading-none is
                    what keeps the heading's line box down to its text. A bare
                    text-xl silently deletes it — Tailwind's font-size utilities
                    carry a default line-height, so tailwind-merge drops the
                    earlier leading-none from the base class, and the title
                    renders at line-height 1.75rem on 20px text. The ~4px of
                    half-leading that adds above the glyphs sits on top of the
                    card's py-6, which is why this box read as having more space
                    over "Shipping Method" than under the last rate. The /none
                    modifier sets size and leading in one class, so there is
                    nothing left for the merge to resolve. */}
                <CardHeader className="px-4 lg:gap-1.5 gap-0">
                  <CardTitle className="lg:text-xl/none text-lg font-display font-semibold">Shipping Method</CardTitle>
                  <p className="mt-0 text-sm leading-5 text-muted-foreground">
                    Select your preferred delivery speed
                  </p>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {shippingRates.map((rate) => (
                      <button
                        key={rate.id}
                        onClick={() => {
                          if (!isUpdatingCart) setSelectedShippingRateId(rate.id);
                        }}
                        disabled={isUpdatingCart}
                        className={cn(
                          "w-full flex items-center justify-between gap-4 p-4 rounded-xl border-2 transition-all duration-200",
                          selectedShippingRateId === rate.id
                            ? "border-primary bg-primary/10 shadow-sm ring-2 ring-primary/20"
                            : "border-border hover:border-primary/60 hover:bg-accent/50 hover:shadow-sm",
                          isUpdatingCart && "opacity-70 cursor-wait"
                        )}
                      >
                        <div className="flex items-center gap-4 min-w-0 flex-1">
                          <div className={cn(
                            "h-10 w-10 rounded-lg flex items-center justify-center shrink-0 transition-colors",
                            selectedShippingRateId === rate.id
                              ? "bg-primary/20 text-primary"
                              // bg-muted, not bg-secondary: brand config
                              // overrides --secondary with the account's accent
                              // colour (see lib/brand/css-variables.ts), so on a
                              // tenant whose secondary is dark this chip turned
                              // into a dark block with a muted-grey truck on it
                              // and the icon read as missing. --muted is never
                              // branded, so it stays the neutral chip this was
                              // meant to be.
                              : "bg-muted text-muted-foreground"
                          )}>
                            {isUpdatingCart && selectedShippingRateId === rate.id ? (
                              <SpinnerGap className="h-5 w-5 animate-spin" />
                            ) : (
                              <Truck className="h-5 w-5" weight="fill" />
                            )}
                          </div>
                          <span className="font-semibold text-base truncate">
                            {rate.description || "Standard Shipping"}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-lg font-bold text-primary">${rate.price.toFixed(2)}</span>
                          {selectedShippingRateId === rate.id && (
                            <div className="h-6 w-6 rounded-full bg-primary flex items-center justify-center">
                              <Check className="h-4 w-4 text-primary-foreground" weight="bold" />
                            </div>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Shipping Rate Errors */}
            {fulfillmentType === "ship" && selectedAddressId && !isFetchingShippingRates && shippingRates.length === 0 && shippingRateErrors.length > 0 && (
              <Card className="border-destructive/30 bg-destructive/5 shadow-sm">
                {/* No pt-6: Card already supplies py-6, so adding it here made
                    the top inset 48px against 24px at the bottom — same
                    doubling as item 35's card. */}
                <CardContent>
                  <div className="flex gap-3 min-w-0">
                    <div className="shrink-0 h-10 w-10 rounded-lg bg-destructive/10 flex items-center justify-center">
                      <WarningCircle className="h-5 w-5 text-destructive" weight="fill" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <p className="font-semibold text-base text-destructive">Unable to calculate shipping</p>
                      <ul className="text-sm text-muted-foreground space-y-1.5 mt-1 break-words">
                        {shippingRateErrors.map((error, index) => (
                          <li key={index} className="flex min-w-0 items-start gap-1.5">
                            <span className="shrink-0 mt-0.5">•</span>
                            <span className="min-w-0 break-all">{error}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="text-sm text-muted-foreground mt-3">
                        Please verify your address or try a different shipping address.
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Section 4: Payment */}
            <Card className={cn(
              "border-border bg-card shadow-sm transition-all gap-3 py-4",
              !isFulfillmentComplete && "border-dashed",
              isFulfillmentComplete && "hover:shadow-md"
            )}>
              {/* No pb-*: Card's own flex gap-6 already separates header from
                  content, so pb-5 stacked 20px on that 24px gap and left 44px
                  of dead space under the heading. Same on every header card on
                  this page — change them together or the page loses its rhythm.

                  No space-y-1 either: CardHeader is a GRID, so its own gap-1.5
                  spaces the title from the description and space-y-1's margin
                  just added 4px to it.

                  leading-5 on the description for the same reason the mt-0 is
                  there — app.css styles every <p> as prose (leading-7, and
                  mt-6 when it isn't a first child). The 28px line box on 14px
                  text put ~7px of half-leading above AND below the text, which
                  read as a gap under the heading and another one over the card
                  content. mt-0 alone only fixed the first of those. */}
              <CardHeader className="px-4 lg:gap-1.5 gap-0">
                <CardTitle className="lg:text-xl/none text-lg font-display font-semibold mb-0">Payment</CardTitle>
                {!isFulfillmentComplete ? (
                  <p className="mt-0 flex items-center gap-2 text-sm leading-5 text-muted-foreground">
                    <LockSimple className="h-4 w-4" />
                    Complete delivery details to proceed with payment
                  </p>
                ) : (
                  <p className="mt-0 text-sm leading-5 text-muted-foreground">
                    Choose your payment method
                  </p>
                )}
              </CardHeader>
              <CardContent className="space-y-6 px-4">
                {isFulfillmentComplete ? (
                  <>
                    {/* Updating indicator */}
                    {isUpdatingCart && (
                      <div className="flex items-center gap-2 p-3 rounded-lg bg-primary/5 border border-primary/20 text-sm text-primary">
                        <SpinnerGap className="h-4 w-4 animate-spin shrink-0" />
                        <span>Updating order totals...</span>
                      </div>
                    )}

                    {/* Payment Method Options */}
                    <div className={cn("space-y-4", isUpdatingCart && "opacity-60 pointer-events-none")}>
                      {/* Credit Card Option */}
                      <div className="space-y-3">
                        <button
                          onClick={() => {
                            setPaymentMethod("credit_card");
                            setPaymentError(null);
                          }}
                          className={cn(
                            "w-full flex items-center gap-4 p-5 rounded-xl border-2 text-left transition-all duration-200",
                            paymentMethod === "credit_card"
                              ? "border-primary bg-primary/5 shadow-md ring-1 ring-primary/20"
                              : "border-border hover:border-primary/40 hover:bg-foreground/5 hover:shadow-sm"
                          )}
                        >
                          <div className={cn(
                            "h-12 w-12 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200",
                            paymentMethod === "credit_card"
                              ? "bg-primary text-primary-foreground shadow-sm"
                              : "bg-muted text-muted-foreground"
                          )}>
                            <CreditCard className="h-6 w-6" weight="fill" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-base">Credit Card</p>
                            <p className="text-sm text-muted-foreground mt-0">Pay securely with your card</p>
                          </div>
                          {paymentMethod === "credit_card" && (
                            <div className="h-7 w-7 rounded-full bg-primary flex items-center justify-center shadow-sm">
                              <Check className="h-4 w-4 text-primary-foreground" weight="bold" />
                            </div>
                          )}
                        </button>

                        {/* Credit Card Payment Form - Nested below the option */}
                        {paymentMethod === "credit_card" &&
                          account?.storefrontPaymentProvider !== "north" &&
                          paymentIntentClientSecret &&
                          customerSessionClientSecret &&
                          account?.stripeConnectedAccountId &&
                          account?.stripePublishableKey && (
                            <div className="ml-0 pl-0 animate-in slide-in-from-top-2 duration-300">
                              <div className={cn(
                                "rounded-xl border-2 border-border bg-background overflow-hidden",
                                isUpdatingCart && "opacity-60 pointer-events-none"
                              )}>
                                <div className="p-5 space-y-5">
                                  <StripeProvider
                                    clientSecret={paymentIntentClientSecret}
                                    customerSessionClientSecret={customerSessionClientSecret}
                                    stripeConnectedAccountId={account.stripeConnectedAccountId}
                                    stripePublishableKey={account.stripePublishableKey}
                                  >
                                    <ExpressCheckoutWrapper onError={setPaymentError} />
                                    <StripePaymentSection
                                      isSubmitting={isSubmitting || isUpdatingCart}
                                      orderTotal={orderTotal}
                                      customerEmail={customer?.email}
                                      error={paymentError}
                                      onError={setPaymentError}
                                    />
                                  </StripeProvider>
                                </div>
                              </div>
                            </div>
                          )}

                        {/* North Embedded Checkout (when the account uses North instead of Stripe) */}
                        {paymentMethod === "credit_card" && account?.storefrontPaymentProvider !== "stripe" && account?.northPaymentMethodId && (
                          <div className="ml-0 pl-0 animate-in slide-in-from-top-2 duration-300">
                            <div className={cn(
                              "rounded-xl border-2 border-border bg-background overflow-hidden",
                              isUpdatingCart && "opacity-60 pointer-events-none"
                            )}>
                              <div className="p-5">
                                {isFulfillmentComplete ? (
                                  <NorthCheckoutProvider>
                                    <NorthCheckoutSection
                                      salesOrderId={salesOrder?.id ?? null}
                                      paymentMethodId={account.northPaymentMethodId}
                                      orderTotal={orderTotal}
                                      isSubmitting={isSubmitting || isUpdatingCart}
                                      canSaveCard={!!customer}
                                      savedCards={(customer?.customerPaymentMethods || []).filter(
                                        (pm: any) => pm.paymentMethodType === "North"
                                      )}
                                      error={paymentError}
                                      onError={setPaymentError}
                                      onPay={handleNorthPay}
                                    />
                                  </NorthCheckoutProvider>
                                ) : (
                                  <div className="flex flex-col items-center gap-3 py-4 text-center">
                                    {isUpdatingCart ? (
                                      <>
                                        <SpinnerGap className="h-8 w-8 animate-spin text-primary" />
                                        <p className="text-sm font-medium text-muted-foreground">Preparing payment...</p>
                                      </>
                                    ) : (
                                      <p className="text-sm font-medium text-muted-foreground mt-0">
                                        Complete delivery details to proceed with card payment
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Credit Card Loading State (Stripe accounts only) */}
                        {paymentMethod === "credit_card" && !account?.northPaymentMethodId && (!paymentIntentClientSecret || !account?.stripeConnectedAccountId) && (
                          <div className="ml-0 pl-0 animate-in slide-in-from-top-2 duration-300">
                            <div className="rounded-xl border-2 border-border bg-accent/30 p-6 text-center">
                              {isUpdatingCart ? (
                                <div className="flex flex-col items-center justify-center gap-3">
                                  <SpinnerGap className="h-8 w-8 animate-spin text-primary" />
                                  <p className="text-sm font-medium text-muted-foreground">Preparing payment...</p>
                                </div>
                              ) : (
                                <div className="flex flex-col items-center gap-3">
                                  <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center">
                                    <CreditCard className="h-6 w-6 text-muted-foreground" />
                                  </div>
                                  <p className="text-sm font-medium text-muted-foreground mt-0">
                                    Complete delivery details to proceed with card payment
                                  </p>
                                </div>
                              )}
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
                            className={cn(
                              "w-full flex items-start gap-4 p-5 rounded-xl border-2 text-left transition-all duration-200",
                              paymentMethod === "credit_terms"
                                ? "border-primary bg-primary/5 shadow-md ring-1 ring-primary/20"
                                : "border-border",
                              !canUseCreditTerms
                                ? "opacity-50 cursor-not-allowed bg-muted/50"
                                : "hover:border-primary/40 hover:bg-foreground/5 hover:shadow-sm"
                            )}
                          >
                            <div className={cn(
                              "h-12 w-12 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200",
                              paymentMethod === "credit_terms"
                                ? "bg-primary text-primary-foreground shadow-sm"
                                : "bg-muted text-muted-foreground"
                            )}>
                              <Wallet className="h-6 w-6" weight="fill" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-base">Credit Terms</p>
                              {/* mt-0: not a first child, so the global
                                  "p:not(:first-child) { mt-6 }" rule pushed this
                                  24px off its heading — the Credit Card option
                                  above already carries the same fix. */}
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
                                <Check className="h-4 w-4 text-primary-foreground" weight="bold" />
                              </div>
                            )}
                          </button>

                          {/* Credit Terms Payment Form - Nested below the option */}
                          {paymentMethod === "credit_terms" && canUseCreditTerms && (
                            <div className="ml-0 pl-0 animate-in slide-in-from-top-2 duration-300">
                              <div className={cn(
                                "rounded-xl border-2 border-primary/30 bg-gradient-to-br from-primary/10 via-primary/5 to-background p-6 shadow-sm",
                                isUpdatingCart && "opacity-60"
                              )}>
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
                                <div className="flex flex-col sm:flex-row gap-3">
                                  <Button
                                    onClick={() => setIsConfirmModalOpen(true)}
                                    disabled={isSubmitting || isUpdatingCart}
                                    size="lg"
                                    className="w-full h-12 text-base font-semibold shadow-md hover:shadow-lg transition-all disabled:cursor-not-allowed"
                                  >
                                    {isSubmitting ? (
                                      <>
                                        <SpinnerGap className="mr-2 h-5 w-5 animate-spin" />
                                        Placing Order...
                                      </>
                                    ) : isUpdatingCart ? (
                                      <>
                                        <SpinnerGap className="mr-2 h-5 w-5 animate-spin" />
                                        Updating totals...
                                      </>
                                    ) : (
                                      <>
                                        <CheckCircle className="mr-2 h-5 w-5" weight="fill" />
                                        Place Order - {formatCurrency(orderTotal)}
                                      </>
                                    )}
                                  </Button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="text-center py-12">
                    <div className="flex flex-col items-center gap-4">
                      <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center">
                        <LockSimple className="h-8 w-8 text-muted-foreground" weight="fill" />
                      </div>
                      <div className="space-y-1">
                        <p className="font-semibold text-base">Payment Locked</p>
                        {/* mt-0 so space-y-1 actually sets this gap; the global
                            paragraph margin was overriding it with 24px. */}
                        <p className="mt-0 text-sm text-muted-foreground max-w-xs mx-auto">
                          Please complete the delivery details above to unlock payment options
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Order Summary Sidebar - Desktop */}
          <div className="lg:col-span-1 min-w-0">
            <Card className="border-border bg-card shadow-lg sticky top-6 gap-3 py-4">
              {/* Header matches the other cards on this page (no pb-*, no rule —
                  Card's own gap-6 spaces header from content; a pb-* would stack
                  on it, which is what left 44px of dead space under the Payment
                  heading). It used to carry a full-bleed border-b, which no other
                  card header here has, and the Separator below the item list
                  already divides the card — the two rules read as a double line
                  with dead space between them.
                  grid-rows-[auto]: this header has only a title, so the default
                  grid-rows-[auto_auto] left an empty second row whose 6px gap
                  still counted underneath it. */}
              <CardHeader className="grid-rows-[auto] px-4">
                <CardTitle className="lg:text-xl/none text-lg font-display font-semibold flex items-center justify-between">
                  <span>Order Summary</span>
                  {isUpdatingCart && (
                    <SpinnerGap className="h-4 w-4 animate-spin text-primary" />
                  )}
                </CardTitle>
              </CardHeader>
              {/* No pt-5: Card's gap-6 already spaces header from content.
                  space-y-3 is the summary's single spacing value — it sets the
                  gap around both rules, and the totals rows below repeat it so
                  every gap in the card is the same 12px. */}
              <CardContent className="space-y-3 px-4">
                {/* Order Items */}
                {/* The list scrolls only when it has more rows than fit, and a
                    fade marks the cut so a clipped row reads as "more below"
                    rather than as a broken card. Five rows is what max-h-80
                    holds at this row height: change one and change the other. */}
                <div className="relative -mt-2">
                <div className={cn(
                  // divide-y, not a gap: a hairline between rows separates
                  // them without adding height, and the first row keeps sitting
                  // tight under the heading.
                  "space-y-0 divide-y divide-border/60 overflow-y-auto scrollbar-thin p-1 -mx-1 mb-0",
                  summaryItems.length > 5 && "max-h-80",
                )}>
                  {summaryItems.map((item: any) => {
                    const itemVariantId = (item as CartLineItem).variant?.id || (item as LocalCartItem).variantId;
                    const isUnshippable = unshippableVariantIds.has(itemVariantId);
                    const isHighlighted = showUnshippableHighlight && isUnshippable;
                    return (
                      <div
                        key={(item as CartLineItem).id || (item as LocalCartItem).variantId}
                        className={cn(
                          "flex items-center gap-3 text-sm py-1.5 rounded-lg transition-all",
                          isHighlighted
                            ? "bg-yellow-500/5 ring-1 ring-yellow-500/30"
                            : ""
                        )}
                      >
                        <div className="h-12 w-12 rounded-lg bg-muted flex items-center justify-center overflow-hidden shrink-0 border border-border">
                          {(item as CartLineItem).variant?.mainPhoto?.thumbUrl || (item as LocalCartItem).imageUrl ? (
                            <img
                              src={(item as CartLineItem).variant?.mainPhoto?.thumbUrl || (item as LocalCartItem).imageUrl || ""}
                              alt={(item as CartLineItem).variant?.product?.title || (item as LocalCartItem).name}
                              className="h-full w-full object-contain p-0.5"
                            />
                          ) : (
                            <Package className="h-5 w-5 text-muted-foreground" />
                          )}
                        </div>
                        {/* Name on its own line across the full width, then
                            quantity and line total facing each other beneath
                            it. The price sits inside this column rather than
                            beside it, so the name can run the whole way to the
                            right edge and the two numbers share one baseline. */}
                        <div className="flex-1 min-w-0">
                          <p
                            className="truncate font-semibold text-sm leading-tight"
                            title={(item as CartLineItem).variant?.product?.title || (item as LocalCartItem).name}
                          >
                            {(item as CartLineItem).variant?.product?.title || (item as LocalCartItem).name}
                          </p>
                          {/* The chosen option, under the name as the cart and
                              the order details print it. Without it two
                              variants of one product -- the 13" and the 15"
                              Macbook Pro -- are two identical rows at
                              different prices on the last screen before
                              paying. */}
                          {(() => {
                            // Either shape: a server cart line carries the
                            // option values under its variant, the signed-out
                            // client's own line carries them on the line
                            // itself, and this list renders whichever exists.
                            const itemOptions = meaningfulOptions(
                              (item as CartLineItem).variant?.options ?? (item as any).options,
                              (item as CartLineItem).variant?.sku ?? (item as any).sku,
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
                            <div className="flex min-w-0 items-center gap-2">
                              {/* The unit price rides beside the quantity, as
                                  the order details print it: on a line of two
                                  or more it is the figure that explains the
                                  total, and it costs no extra row here. */}
                              <p className="mt-0 min-w-0 truncate text-xs leading-tight text-muted-foreground">
                                Qty: {(item as CartLineItem).quantity || (item as DisplayCartItem).quantity}
                                {((item as CartLineItem).quantity || (item as DisplayCartItem).quantity) > 1 && (
                                  <span className="tabular-nums">
                                    {" × "}
                                    {formatCurrency(
                                      (item as CartLineItem).unitPrice ?? (item as LocalCartItem).price
                                    )}
                                  </span>
                                )}
                              </p>
                              {isUnshippable && (
                                <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 border-destructive/30 bg-destructive/10 text-destructive">
                                  Pickup only
                                </Badge>
                              )}
                            </div>
                            <p className="mt-0 shrink-0 font-bold text-sm leading-tight tabular-nums">
                              {formatCurrency(
                                (item as CartLineItem).totalPrice ||
                                ((item as LocalCartItem).price * (item as DisplayCartItem).quantity)
                              )}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {summaryItems.length > 5 && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 rounded-b-lg bg-gradient-to-t from-card to-transparent" />
                )}
                </div>

                <Separator />

                {/* Same space-y-3 as CardContent: these rows sit between two
                    rules, and at space-y-2 the gap between Subtotal and Tax
                    read as a tighter cluster than the ones above, below and
                    under the second rule. One value spaces the whole summary. */}
                <div className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">
                      Subtotal (
                      {serverCart?.totalItems ||
                        items.reduce((sum, i) => sum + i.quantity, 0)}{" "}
                      items)
                    </span>
                    <span>
                      {formatCurrency(
                        salesOrder?.subtotal ||
                        serverCart?.subtotal ||
                        items.reduce(
                          (sum, i) => sum + i.price * i.quantity,
                          0
                        )
                      )}
                    </span>
                  </div>

                  {fulfillmentType === "ship" && (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Shipping</span>
                      <span>
                        {isUpdatingCart ? (
                          <Skeleton className="h-4 w-16 inline-block" />
                        ) : shippingRateErrors.length > 0
                          ? "—"
                          : salesOrder?.totalShipping !== undefined && salesOrder.totalShipping > 0
                            ? formatCurrency(salesOrder.totalShipping)
                            : selectedShippingRateId && shippingRates.length > 0
                              ? formatCurrency(
                                shippingRates.find(
                                  (r) => r.id === selectedShippingRateId
                                )?.price || 0
                              )
                              : "—"}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Tax</span>
                    <span>
                      {isUpdatingCart ? (
                        <Skeleton className="h-4 w-16 inline-block" />
                      ) : salesOrder?.totalTax !== undefined
                        ? formatCurrency(salesOrder.totalTax)
                        : "—"}
                    </span>
                  </div>
                </div>

                <Separator />

                <div className="flex justify-between items-center p-4 rounded-xl bg-primary/5 border border-primary/20">
                  <span className="font-bold text-lg">Total</span>
                  <span className="text-2xl font-bold text-foreground">
                    {isUpdatingCart ? (
                      <Skeleton className="h-7 w-24 inline-block" />
                    ) : (
                      formatCurrency(orderTotal)
                    )}
                  </span>
                </div>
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
              <span className="text-xl font-bold text-primary">{formatCurrency(orderTotal)}</span>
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
                  Placing Order...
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
