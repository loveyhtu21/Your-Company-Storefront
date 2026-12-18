"use client";

import { useEffect } from "react";
import { Link } from "react-router";
import { Card, CardContent } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { OrderStatusTracker } from "./order-status-tracker";
import { TrackingInfo } from "./tracking-info";
import { ContactShippingSection } from "./contact-shipping-section";
import { PaymentDeliverySection } from "./payment-delivery-section";
import { OrderSummary } from "./order-summary";
import { OrderMap } from "./order-map";
import { formatCurrency, getStatusColor, formatStatusLabel, formatDate, getPaymentState } from "./utils";
import type { OrderStatusOrder } from "./types";
import {
  ArrowLeft,
  Package,
  WarningCircle,
  CheckCircle,
} from "@phosphor-icons/react";

interface OrderStatusPageProps {
  order: OrderStatusOrder | null;
  error: string | null;
  paymentSuccess?: boolean;
  hideProgressBar?: boolean;
  showBackToOrders?: boolean;
}

export function OrderStatusPage({ order, error, paymentSuccess, hideProgressBar, showBackToOrders }: OrderStatusPageProps) {
  // Clear cart on successful payment
  useEffect(() => {
    if (paymentSuccess && typeof window !== "undefined") {
      try {
        localStorage.removeItem("cart-storage");
      } catch {
        // Ignore localStorage errors
      }
    }
  }, [paymentSuccess]);

  // The payment went through but the order can no longer be fetched: a card
  // payment on an id-only legacy link (no ?t=) settles the order, and the API
  // closes the id the moment the balance is settled. The confirmation comes
  // from the payment response itself, so confirm it here instead of reporting
  // the order missing.
  if ((error || !order) && paymentSuccess) {
    return (
      <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-16">
        <Card className="max-w-md mx-auto border-border bg-card">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <div className="rounded-full bg-green-500/10 p-6 mb-6">
              <CheckCircle className="h-12 w-12 text-green-700 dark:text-green-400" weight="fill" />
            </div>
            <h2 className="text-xl font-medium mb-2">Payment Successful!</h2>
            <p className="mt-0 text-muted-foreground text-center max-w-md mb-6">
              Your payment has been received and this order is settled. A settled
              order can&apos;t be opened from this link anymore, so ask the store
              for a new link if you need to see its details again.
            </p>
            <Button asChild>
              <Link to="/products">
                Continue Shopping
                <ArrowLeft className="ml-2 h-4 w-4 rotate-180" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Error state.
  //
  // A signed-out visitor is here from a payment link, and the overwhelmingly
  // likely reason the order will not load is that they PAID it: settling the
  // balance closes the id the link carries. Telling them the order does not
  // exist, and to check the order number, is both wrong and useless advice to
  // someone whose money has already arrived. They get the expired-link wording
  // and a neutral mark instead of the destructive one.
  if (error || !order) {
    return (
      <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-16">
        <Card className="max-w-md mx-auto border-border bg-card">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <div className={`rounded-full p-6 mb-6 ${showBackToOrders ? "bg-destructive/10" : "bg-muted"}`}>
              <Package className={`h-12 w-12 ${showBackToOrders ? "text-destructive" : "text-muted-foreground"}`} />
            </div>
            <h2 className="text-xl font-medium mb-2">
              {showBackToOrders ? "Order not found" : "This link has expired"}
            </h2>
            <p className="text-muted-foreground text-center max-w-md mb-6">
              {showBackToOrders
                ? "We couldn't find an order with that ID. Please check the order number and try again."
                : "This link can't open the order anymore. If it has been paid in full it is settled, and a settled order's link stops working. Ask the store for a new link if you need to see it."}
            </p>
            <Button asChild>
              <Link to="/products">
                Continue Shopping
                <ArrowLeft className="ml-2 h-4 w-4 rotate-180" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isCancelled = order.cancelled || order.status === "cancelled";
  const isShipped =
    order.fulfillmentStatus === "fulfilled" || order.status === "fulfilled";
  const paymentState = getPaymentState(order);
  const isPaymentFailed = paymentState === "failed";
  // COD and credit-term orders are unpaid by design, so only card orders are
  // actually waiting on the customer to do something.
  const isPaymentPending = paymentState === "pending" && !order.paymentTerm;
  const isPickup = order.destinationType === "pick_up";
  // Paying again happens on this store's own order checkout, which uses the
  // account's processor (North or Stripe). It used to be a Stripe Payment Link
  // (`stripePaymentLink`), which sent a North account's shoppers to Stripe and
  // made the API create a new Stripe Price and Payment Link on every page view.
  const payOrderPath =
    (order.balanceDue ?? 0) > 0 ? `/orders/${order.id}/checkout` : null;

  // Format order number and date like orders page
  const displayNumber = order.formattedNumber || (order.number ? `#${order.number}` : order.id?.slice(0, 8));
  const createdDate = formatDate(order.createdAt);

  return (
    <div className="min-h-screen bg-background overflow-x-hidden">
      <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-3 lg:py-4 mb-4 lg:mb-0">
        {/* Back Navigation. The link keeps py-2 as a touch target; -mt-2 cancels
            it against the page padding and mb-3/4 (+ the 8px of bottom padding)
            lands the visual gaps on the homepage's 20px/24px rhythm. */}
        <Link
          to={showBackToOrders ? "/orders" : "/products"}
          preventScrollReset={showBackToOrders}
          className="group inline-flex items-center gap-2 px-2 py-2 -ml-2 -mt-2 text-sm text-muted-foreground hover:text-foreground active:text-foreground transition-colors mb-1 lg:mb-2 touch-manipulation"
        >
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
          <span>{showBackToOrders ? "Back to Orders" : "Continue Shopping"}</span>
        </Link>

        {/* Payment Success Banner */}
        {paymentSuccess && (
          <div className="mb-6 p-4 rounded-lg bg-green-500/10 border border-green-500/30 flex items-start gap-3">
            <CheckCircle className="h-5 w-5 text-green-700 dark:text-green-400 shrink-0 mt-0.5" weight="fill" />
            <div>
              <p className="font-medium leading-6 text-green-700 dark:text-green-400">Payment Successful!</p>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">
                Your order has been confirmed and payment has been received.
              </p>
            </div>
          </div>
        )}

        {/* Main Grid */}
        <div className="grid gap-4 lg:grid-cols-[1fr_400px] lg:gap-4">
          {/* Left Column - Main Card */}
          <div className="space-y-6 min-w-0">
            <Card className="border-border bg-card shadow-card overflow-hidden py-4">
              {/* Horizontal padding only: Card already supplies py-6, so a
                  full p-* here would double the vertical inset and stop this
                  card matching the Order Details card beside it. */}
              <CardContent className="px-4 space-y-4">
                {/* Order Header Row - pb-6 keeps the rule symmetric: the
                    card's space-y-6 (24px) sits below the border, so the same
                    24px of padding above it puts the divider exactly midway
                    between the date and the section that follows. */}
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between lg:gap-4 lg:pb-4 gap-3 pb-4 border-b border-border">
                  <div className="space-y-0 lg:space-y-0 min-w-0">
                    <p className="text-base font-semibold text-foreground truncate">
                      Order {displayNumber}
                    </p>
                    {createdDate && (
                      <p className="text-sm text-muted-foreground mt-0">{createdDate}</p>
                    )}
                  </div>
                  
                  {/* Status Badges - Match Backend Logic */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {/* For Draft Orders: Show only draftStatus */}
                    {order.isDraft ? (
                      order.draftStatus && (
                        <Badge 
                          className={`${getStatusColor(order.draftStatus)} text-xs px-2 py-0.5`}
                        >
                          {formatStatusLabel(order.draftStatus)}
                        </Badge>
                      )
                    ) : (
                      <>
                        {/* For Sales Orders: Match backend _sales_order.html.erb logic */}
                        {/* Financial Status Badge - Always shown */}
                        {order.financialStatus && (
                          <Badge 
                            variant="outline" 
                            className={`${getStatusColor(order.financialStatus)} text-xs px-2 py-0.5`}
                          >
                            {order.paymentTerm?.statusI18n && order.financialStatus !== "paid" 
                              ? order.paymentTerm.statusI18n 
                              : formatStatusLabel(order.financialStatus)}
                          </Badge>
                        )}
                        
                        {/* Fulfillment Status Badge - Always shown */}
                        <Badge 
                          variant="outline" 
                          className={`${getStatusColor(order.fulfillmentStatus || "unfulfilled")} text-xs px-2 py-0.5`}
                        >
                          {formatStatusLabel(order.fulfillmentStatus || "unfulfilled")}
                        </Badge>
                        
                        {/* Order Status Badge - Only shown when cancelled */}
                        {(order.cancelled || order.status === "cancelled") && (
                          <Badge 
                            className={`${getStatusColor("cancelled")} text-xs px-2 py-0.5`}
                          >
                            {formatStatusLabel("cancelled")}
                          </Badge>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Cancellation Banner */}
                {isCancelled && (
                  <div className="flex items-center gap-3 p-4 rounded-lg bg-destructive/10 border border-destructive/30">
                    <WarningCircle className="h-6 w-6 text-destructive shrink-0" />
                    <p className="font-medium text-destructive">
                      This order has been cancelled
                    </p>
                  </div>
                )}

                {/* Order Status Tracker */}
                {!isCancelled && !hideProgressBar && (
                  <OrderStatusTracker
                    status={order.status}
                    paymentFailed={isPaymentFailed}
                    fulfillmentStatus={order.fulfillmentStatus}
                    isDraft={order.isDraft}
                    draftStatus={order.draftStatus}
                    destinationType={order.destinationType}
                  />
                )}

                {/* Payment Failed Alert */}
                {isPaymentFailed && !isCancelled && (
                  <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/30">
                    <p className="text-sm leading-5 text-destructive">
                      Payment failed. Please update your payment method to complete this order.
                    </p>
                    {payOrderPath && (
                      <Link
                        to={payOrderPath}
                        className="text-sm text-primary hover:underline mt-2 inline-block"
                      >
                        Retry Payment →
                      </Link>
                    )}
                  </div>
                )}

                {/* Payment Pending Notice */}
                {isPaymentPending && !isCancelled && !isPaymentFailed && (
                  <div className="p-4 rounded-lg bg-yellow-500/10 border border-yellow-500/30 my-4">
                    {/* leading-5: the base `p { leading-7 }` rule poisons
                        --tw-leading, so text-sm alone still renders a 28px
                        line box and the banner's padding reads uneven. */}
                    <p className="text-sm leading-5 text-amber-700 dark:text-amber-300">
                      Payment pending. Complete payment to process your order.
                    </p>
                    {payOrderPath && (
                      <Link
                        to={payOrderPath}
                        className="text-sm text-primary hover:underline mt-2 inline-block"
                      >
                        Complete Payment →
                      </Link>
                    )}
                  </div>
                )}

                {/* Map Section - Shows for both shipping and pickup */}
                <OrderMap
                  destinationAddress={order.destinationAddress}
                  location={order.location}
                  destinationType={order.destinationType}
                />

                {/* Tracking Information - Only if shipped */}
                {isShipped && !isPickup && (
                  <TrackingInfo
                    fulfillmentStatus={order.fulfillmentStatus}
                    shippingDescription={order.shippingDescription}
                  />
                )}

                {/* Contact & Shipping Row. An id-only payment link gets the
                    API's reduced payable summary — no customer, no addresses —
                    so there is nothing to draw here. */}
                {(order.customer || order.destinationAddress || order.location) && (
                  <ContactShippingSection
                    customer={order.customer}
                    destinationAddress={order.destinationAddress}
                    location={order.location}
                    destinationType={order.destinationType}
                  />
                )}

                {/* Payment & Delivery Row */}
                <PaymentDeliverySection
                  order={order}
                />

                {/* Tax section removed as requested */}
              </CardContent>
            </Card>
          </div>

          {/* Right Column - Order Summary */}
          <div className="lg:sticky lg:top-6 lg:self-start min-w-0">
            <OrderSummary order={order} />
          </div>
        </div>
      </div>
    </div>
  );
}
