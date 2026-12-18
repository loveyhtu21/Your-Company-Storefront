import { Link, useRouteLoaderData, useNavigate } from "react-router";
import type { Route } from "./+types/index";
import type { loader as layoutLoader } from "../orders.$number._layout";
import { MainLayout } from "~/components/layout";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Separator } from "~/components/ui/separator";
import { addressOneLine, joinAddressParts } from "~/lib/utils";
import {
  ArrowLeft,
  Package,
  MapPin,
  CreditCard,
  Truck,
  SignIn,
  WarningCircle,
  FileText,
  CalendarBlank,
} from "@phosphor-icons/react";
import { format } from "date-fns";
import { useEffect } from "react";
import { getStatusColor } from "~/components/features/order-status/utils";

function formatAddress(address: any) {
  if (!address) return null;
  const parts = [
    address.name || [address.firstName, address.lastName].filter(Boolean).join(" "),
    address.company,
    joinAddressParts([address.address1, address.address2]),
    joinAddressParts([address.city, address.state, address.zipCode]),
  ].filter(Boolean);
  return parts;
}

function formatDate(dateString: string | undefined) {
  if (!dateString) return null;
  try {
    return format(new Date(dateString), "MMMM d, yyyy 'at' h:mm a");
  } catch {
    return null;
  }
}

function formatStatusLabel(status: string) {
  return status
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export default function OrderIndex() {
  const loaderData = useRouteLoaderData<typeof layoutLoader>("routes/orders.$number._layout");
  const navigate = useNavigate();

  const isAuthenticated = loaderData?.isAuthenticated ?? false;
  const order = loaderData?.order;
  const isDraftOrder = loaderData?.isDraftOrder ?? false;
  const orderError = loaderData?.orderError;

  // Redirect sales orders (non-draft) to the public status page
  useEffect(() => {
    if (order && !isDraftOrder) {
      navigate(`/orders/${order.id}/status`, { replace: true });
    }
  }, [order, isDraftOrder, navigate]);

  if (!isAuthenticated) {
    return (
      <MainLayout>
        <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-3 lg:py-4">
          <Card className="border-border bg-card">
            <CardContent className="flex flex-col items-center justify-center py-6">
              <div className="rounded-full bg-muted p-6 mb-6">
                <SignIn className="h-12 w-12 text-muted-foreground" />
              </div>
              <h2 className="text-xl font-medium mb-2">
                Sign in to view order details
              </h2>
              <p className="text-muted-foreground text-center max-w-md mb-6">
                Please sign in to your account to view your order details.
              </p>
              <Button asChild>
                <Link to="/login?redirect=/orders">Sign In</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </MainLayout>
    );
  }

  if (!order) {
    return (
      <MainLayout>
        <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-3 lg:py-4">
          <Link
            to="/orders"
            className="group inline-flex items-center gap-2 px-2 py-2 -ml-2 -mt-2 text-sm text-muted-foreground hover:text-foreground active:text-foreground transition-colors mb-1 lg:mb-2 touch-manipulation"
          >
            <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
            Back to Orders
          </Link>

          <Card className="border-border bg-card">
            <CardContent className="flex flex-col items-center justify-center py-6">
              <div className="rounded-full bg-muted p-6 mb-6">
                <Package className="h-12 w-12 text-muted-foreground" />
              </div>
              <h2 className="text-xl font-medium mb-2">
                Order not found
              </h2>
              <p className="text-muted-foreground text-center max-w-md mb-6">
                The order you're looking for doesn't exist or you don't have permission to view it.
              </p>
              <Button asChild>
                <Link to="/orders">View All Orders</Link>
              </Button>
              {orderError && (
                <div className="mt-6 p-4 rounded-lg bg-destructive/10 border border-destructive/20 max-w-md">
                  <div className="flex items-start gap-2">
                    <WarningCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-medium text-destructive">
                        Debug: Order fetch error
                      </p>
                      <p className="text-xs text-destructive/80 mt-1 font-mono">
                        {orderError}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </MainLayout>
    );
  }

  // Sales orders redirect to status page (handled by useEffect above)
  // Only draft orders render here
  if (!isDraftOrder) {
    // Show loading while redirect happens
    return (
      <MainLayout>
        <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-16 text-center">
          <p className="text-muted-foreground">Redirecting to order status...</p>
        </div>
      </MainLayout>
    );
  }

  // Render draft order detail
  return <DraftOrderDetail order={order} />;
}

function DraftOrderDetail({ order }: { order: any }) {
  const displayNumber = order.formattedNumber || order.id?.slice(0, 8);
  const createdDate = formatDate(order.createdAt);
  const lineItems = order.lineItems || [];
  const destinationAddress = formatAddress(order.destinationAddress);
  const locationAddress = formatAddress(order.location?.address);

  const needsPayment = order.draftStatus === "draft";

  return (
    <MainLayout>
      <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-3 lg:py-4">
        <Link
          to="/orders?tab=quotes"
          className="group inline-flex items-center gap-2 px-2 py-2 -ml-2 -mt-2 text-sm text-muted-foreground hover:text-foreground active:text-foreground transition-colors mb-3 lg:mb-4 touch-manipulation"
        >
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
          Back to Quotes
        </Link>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5 lg:mb-6">
          <div>
            <h1 className="flex items-center gap-3">
              <FileText className="h-8 w-8 text-primary" />
              Quote {displayNumber}
            </h1>
            {createdDate && (
              <div className="flex items-center gap-2 text-muted-foreground mt-2">
                <CalendarBlank className="h-4 w-4" />
                Created {createdDate}
              </div>
            )}
            {order.destinationType === "ship" && order.destinationAddress && (
              <p className="text-sm text-muted-foreground mt-2">
                Ship to: {order.destinationAddress.name}{" "}
                {addressOneLine(order.destinationAddress)}
              </p>
            )}
            {order.destinationType !== "ship" && order.location && (
              <p className="text-sm text-muted-foreground mt-2">
                Pick up from: {order.location.name}{" "}
                {[
                  order.location.address?.address1,
                  order.location.address?.city,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2 items-start">
            {order.draftStatus && (
              <Badge className={getStatusColor(order.draftStatus)}>
                {formatStatusLabel(order.draftStatus)}
              </Badge>
            )}
            {order.financialStatus && (
              <Badge variant="outline" className={getStatusColor(order.financialStatus)}>
                {formatStatusLabel(order.financialStatus)}
              </Badge>
            )}
            {needsPayment && (
              <Button size="sm" asChild>
                <Link to={`/orders/${order.id}/checkout`}>
                  <CreditCard className="mr-2 h-4 w-4" />
                  Pay Now
                </Link>
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Package className="h-5 w-5" />
                  Items ({lineItems.length})
                </CardTitle>
              </CardHeader>
              <CardContent>
                {lineItems.length === 0 ? (
                  <p className="text-muted-foreground text-center py-8">
                    No items in this quote.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {lineItems.map((item: any) => (
                      <div
                        key={item.id}
                        className="flex gap-4 p-4 rounded-lg bg-muted"
                      >
                        <div className="h-20 w-20 shrink-0 rounded-lg border border-border bg-card overflow-hidden">
                          {item.variant?.mainPhoto?.thumbUrl || item.variant?.mainPhoto?.url ? (
                            <img
                              src={item.variant.mainPhoto.thumbUrl || item.variant.mainPhoto.url}
                              alt={item.variant?.product?.title || item.sku}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center">
                              <Package className="h-8 w-8 text-muted-foreground/30" />
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <p className="font-medium">
                            {item.variant?.product?.title || item.description || item.sku || "Product"}
                          </p>
                          <p className="text-sm text-muted-foreground font-mono">
                            {item.variant?.sku || item.sku}
                          </p>
                          {item.variant?.options?.filter(Boolean).length > 0 && (
                            <p className="text-sm text-muted-foreground mt-1">
                              {item.variant.options.filter(Boolean).join(" / ")}
                            </p>
                          )}
                          <div className="flex items-center gap-4 mt-2 text-sm">
                            <span className="text-muted-foreground">
                              Qty: {item.quantity}
                            </span>
                            {item.unitPrice && (
                              <span className="text-muted-foreground">
                                @ ${parseFloat(item.unitPrice).toFixed(2)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right">
                          {item.totalPrice ? (
                            <p className="font-display font-bold text-primary">
                              ${parseFloat(item.totalPrice).toFixed(2)}
                            </p>
                          ) : item.unitPrice && item.quantity ? (
                            <p className="font-display font-bold text-primary">
                              ${(parseFloat(item.unitPrice) * item.quantity).toFixed(2)}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle>Quote Summary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>${parseFloat(order.totalLineItems || order.subtotal || 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Shipping</span>
                  <span>${parseFloat(order.totalShipping || 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">
                    Tax {order.taxesIncluded && "(included)"}
                  </span>
                  <span>${parseFloat(order.totalTax || 0).toFixed(2)}</span>
                </div>
                <Separator />
                <div className="flex justify-between font-display font-bold text-lg">
                  <span>Total</span>
                  <span className="text-primary">
                    ${parseFloat(order.total || 0).toFixed(2)}
                  </span>
                </div>
              </CardContent>
            </Card>

            {order.destinationType === "ship" && destinationAddress && (
              <Card className="border-border bg-card">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Truck className="h-5 w-5" />
                    Shipping Address
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-sm text-muted-foreground space-y-1">
                    {destinationAddress.map((line: string, i: number) => (
                      <p key={i}>{line}</p>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {order.destinationType !== "ship" && order.location && (
              <Card className="border-border bg-card">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Truck className="h-5 w-5" />
                    Pickup Location
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="font-medium">{order.location.name}</p>
                  {locationAddress && (
                    <div className="text-sm text-muted-foreground mt-2 space-y-1">
                      {locationAddress.map((line: string, i: number) => (
                        <p key={i}>{line}</p>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileText className="h-5 w-5" />
                  Status
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Status</span>
                    <Badge className={getStatusColor(order.draftStatus || "")}>
                      {order.draftStatus ? formatStatusLabel(order.draftStatus) : "Unknown"}
                    </Badge>
                  </div>
                  {order.paymentTerm && (
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Payment Term</span>
                      <span className="text-sm font-medium">{order.paymentTerm.titleI18n}</span>
                    </div>
                  )}
                  {order.draftStatus === "sent" && (
                    <p className="text-sm text-muted-foreground">
                      This quote has been sent to you. Contact us if you have any questions.
                    </p>
                  )}
                  {order.draftStatus === "expired" && (
                    <p className="text-sm text-amber-700 dark:text-amber-300">
                      This quote has expired. Contact us to request a new quote.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
