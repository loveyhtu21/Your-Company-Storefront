"use client";

import {
  CreditCard,
  Clock,
  Money,
  Truck,
  Storefront,
} from "@phosphor-icons/react";
import { Badge } from "~/components/ui/badge";
import { getStatusColor, getPaymentState } from "./utils";
import type { OrderStatusOrder } from "./types";

interface PaymentDeliverySectionProps {
  order: OrderStatusOrder;
}

export function PaymentDeliverySection({ order }: PaymentDeliverySectionProps) {
  const isPickup = order.destinationType === "pick_up";
  const paymentState = getPaymentState(order);
  const isPaid = paymentState === "paid";
  const isFailed = paymentState === "failed";

  // Determine payment method from API data
  //
  // API returns:
  //   Card payment:  paymentTerm = null,  creditTerms = null
  //   COD:           paymentTerm = { titleI18n: "Cash on Delivery", statusI18n: "COD" }
  //   Credit terms:  paymentTerm = { titleI18n: "Net 30", statusI18n: "..." }, creditTerms = { term: "Net 30" }
  //
  // Priority:
  //   1. No paymentTerm → Card Payment
  //   2. paymentTerm with COD/cash keywords → Cash on Delivery
  //   3. paymentTerm with credit keywords OR customer.creditTerms → Credit Terms
  //   4. paymentTerm with readable title → Show title
  //   5. Fallback → Card Payment

  const getPaymentMethodDisplay = () => {
    // 1. No paymentTerm at all → Card Payment (Stripe/card)
    if (!order.paymentTerm) {
      return {
        icon: <CreditCard className="h-5 w-5" />,
        label: "Card Payment",
        status: isPaid ? "Paid" : isFailed ? "Failed" : "Pending",
        statusColor: isPaid ? "paid" : isFailed ? "failed" : "pending",
      };
    }

    const title = order.paymentTerm.titleI18n || "";
    const statusText = order.paymentTerm.statusI18n || "";
    const lowerTitle = title.toLowerCase();
    const lowerStatus = statusText.toLowerCase();

    // 2. Cash on Delivery
    if (
      lowerTitle.includes("cash") ||
      lowerTitle.includes("cod") ||
      lowerTitle.includes("delivery") ||
      lowerStatus === "cod"
    ) {
      return {
        icon: <Money className="h-5 w-5" />,
        label: "Cash on Delivery",
        status: isPaid ? "Paid" : "Pay on Delivery",
        statusColor: isPaid ? "paid" : "pending",
      };
    }

    // 3. Credit Terms
    if (
      lowerTitle.includes("net") ||
      lowerTitle.includes("term") ||
      lowerTitle.includes("day") ||
      lowerTitle.includes("credit") ||
      lowerTitle.includes("deferred") ||
      order.customer?.creditTerms?.term
    ) {
      const label = title || order.customer?.creditTerms?.term || "Credit Terms";
      return {
        icon: <Clock className="h-5 w-5" />,
        label,
        status: order.balanceDue && order.balanceDue > 0 ? "Due" : "Paid",
        statusColor: order.balanceDue && order.balanceDue > 0 ? "unpaid" : "paid",
      };
    }

    // 4. Any other readable title (not a numeric ID)
    if (title && !/^\d+$/.test(title)) {
      return {
        icon: <CreditCard className="h-5 w-5" />,
        label: title,
        status: isPaid ? "Paid" : isFailed ? "Failed" : "Pending",
        statusColor: isPaid ? "paid" : isFailed ? "failed" : "pending",
      };
    }

    // 5. Fallback → Card Payment
    return {
      icon: <CreditCard className="h-5 w-5" />,
      label: "Card Payment",
      status: isPaid ? "Paid" : isFailed ? "Failed" : "Pending",
      statusColor: isPaid ? "paid" : isFailed ? "failed" : "pending",
    };
  };

  const paymentMethod = getPaymentMethodDisplay();

  return (
    <div className="grid gap-6 sm:grid-cols-2">
      {/* Payment Method. Same heading rule as every other section: 16px to its
          own content at every width. The Delivery column must repeat it
          exactly — they share a grid row. */}
      <div className="space-y-4">
        <h3 className="text-base font-medium text-foreground">
          Payment Method
        </h3>

        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <span className="text-foreground">{paymentMethod.icon}</span>
          </div>
          <div className="flex items-center gap-2">
            <p className="mt-0 text-sm font-medium text-foreground">
              {paymentMethod.label}
            </p>
            <Badge
              variant="outline"
              className={`${getStatusColor(paymentMethod.statusColor)} text-xs px-2 py-0.5`}
            >
              {paymentMethod.status}
            </Badge>
          </div>
        </div>
      </div>

      {/* Delivery Method. The reduced payable summary of an id-only payment
          link carries no destinationType: with nothing to go on, say nothing
          rather than guess at a shipping method. */}
      {(order.destinationType || order.shippingDescription) && (
        <div className="space-y-4">
          <h3 className="text-base font-medium text-foreground">
            Delivery Method
          </h3>

          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              {isPickup ? (
                <Storefront className="h-5 w-5 text-foreground" />
              ) : (
                <Truck className="h-5 w-5 text-foreground" />
              )}
            </div>
            <p className="mt-0 text-sm font-medium text-foreground">
              {isPickup ? "Store Pickup" : order.shippingDescription || "Standard Shipping"}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
