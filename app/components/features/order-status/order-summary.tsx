"use client";

import { Link } from "react-router";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Separator } from "~/components/ui/separator";
import { CaretDown, CaretUp, ArrowRight, Package } from "@phosphor-icons/react";
import { useState } from "react";
import { cn, meaningfulOptions } from "~/lib/utils";
import { formatCurrency } from "./utils";
import type { OrderStatusOrder, OrderLineItem } from "./types";

interface OrderSummaryProps {
  order: OrderStatusOrder;
}

export function OrderSummary({ order }: OrderSummaryProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const lineItems = order.lineItems || [];
  
  // Calculate total item count by summing quantities
  const itemCount = lineItems.reduce((sum: number, item: OrderLineItem) => sum + (item.quantity || 0), 0);

  return (
    // gap-3 and the space-y-3 below are the checkout Order Summary's spacing:
    // one 12px value for the header-to-content gap and for every gap inside
    // the card, so the two summaries read as the same component.
    <Card className="border-border bg-card shadow-card overflow-hidden gap-3 py-4">
      {/* Two overrides of the CardHeader defaults, both about spacing:
          - no pb-*: Card's own flex gap-6 already separates header from
            content, so a pb-4 added to that gap instead of replacing it.
          - grid-rows-[auto]: the default grid-rows-[auto_auto] declares a
            second row for a CardDescription. We render only a title, so that
            row sits empty — but its 6px row-gap still counts, padding the
            header underneath the title and leaving the card bottom-heavy
            (26px above the title, 31px below). One explicit row drops the
            phantom gap; auto-rows-min keeps gap-1.5 working if a description
            is ever added. */}
      <CardHeader className="grid-rows-[auto] px-4">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-lg font-display font-medium truncate">
            Order Details
          </CardTitle>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-sm text-muted-foreground whitespace-nowrap">
              {itemCount} {itemCount === 1 ? "item" : "items"}
            </span>
            <button
              onClick={() => setIsExpanded(!isExpanded)}
              className="p-1 hover:bg-muted rounded-md transition-colors lg:hidden"
              aria-label={isExpanded ? "Collapse" : "Expand"}
            >
              {isExpanded ? (
                <CaretUp className="h-4 w-4 text-muted-foreground" />
              ) : (
                <CaretDown className="h-4 w-4 text-muted-foreground" />
              )}
            </button>
          </div>
        </div>
      </CardHeader>

      <CardContent className={`space-y-3 px-4 ${!isExpanded ? "hidden lg:block" : ""}`}>
        {/* Product List. The checkout Order Summary's rows exactly: one
            hairline between lines instead of a box around each, the name
            across the full width, and quantity and line total facing each
            other on one baseline beneath it. A row carrying an option is
            then the only row that is taller, and by one line. */}
        {lineItems.length === 0 ? (
          <div className="text-center py-4 text-muted-foreground">
            <Package className="h-8 w-8 mx-auto mb-2 opacity-50" />
            <p className="text-sm">No items in this order</p>
          </div>
        ) : (
          <div className="relative -mt-2">
            <div
              className={cn(
                // divide-y, not a gap: a hairline between rows separates them
                // without adding height, and the first row keeps sitting tight
                // under the heading.
                "space-y-0 divide-y divide-border/60 overflow-y-auto scrollbar-thin p-1 -mx-1 mb-0",
                // Only cap the height once there is something to scroll to.
                // Five rows is what max-h-80 holds at this row height: change
                // one and change the other.
                lineItems.length > 5 && "max-h-80",
              )}
            >
              {lineItems.map((item: OrderLineItem) => {
                const unitPrice = item.unitPrice || 0;
                const quantity = item.quantity || 0;
                const totalPrice = item.totalPrice || unitPrice * quantity;
                const title =
                  item.variant?.product?.title || item.description || "Unknown Product";
                const itemOptions = meaningfulOptions(
                  item.variant?.options,
                  item.variant?.sku || item.sku,
                );

                return (
                  <div key={item.id} className="flex items-center gap-3 text-sm py-1.5">
                    <div className="h-12 w-12 rounded-lg bg-muted flex items-center justify-center overflow-hidden shrink-0 border border-border">
                      {item.variant?.mainPhoto?.url ? (
                        <img
                          src={item.variant.mainPhoto.url}
                          alt={title}
                          className="h-full w-full object-contain p-0.5"
                        />
                      ) : (
                        <Package className="h-5 w-5 text-muted-foreground" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="truncate font-semibold text-sm leading-tight" title={title}>
                        {title}
                      </p>
                      {itemOptions.length > 0 && (
                        <p className="mt-0.5 truncate text-xs leading-tight text-muted-foreground">
                          {itemOptions.join(" / ")}
                        </p>
                      )}
                      {/* The unit price rides beside the quantity rather than
                          dropping to a line of its own under the total, which
                          left it facing nothing and made every multi-quantity
                          row taller than its neighbours. */}
                      <div className="mt-0.5 flex items-baseline justify-between gap-3">
                        <p className="mt-0 min-w-0 truncate text-xs leading-tight text-muted-foreground">
                          Qty: {quantity}
                          {quantity > 1 && (
                            <span className="tabular-nums"> × {formatCurrency(unitPrice)}</span>
                          )}
                        </p>
                        <p className="mt-0 shrink-0 font-bold text-sm leading-tight tabular-nums">
                          {formatCurrency(totalPrice)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {lineItems.length > 5 && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 rounded-b-lg bg-gradient-to-t from-card to-transparent" />
            )}
          </div>
        )}

        <Separator />

        {/* Pricing Breakdown. space-y-3 again: these rows sit between two
            rules, and anything tighter reads as a cluster against the 12px
            gaps around it. One value spaces the whole summary. */}
        <div className="space-y-3">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="text-foreground">
              {/* The reduced payable summary has no subtotal; totalLineItems
                  is the same figure under the name the summary carries. */}
              {formatCurrency(order.subtotal ?? order.totalLineItems ?? 0)}
            </span>
          </div>

          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Shipping</span>
            <span className="text-foreground">
              {formatCurrency(order.totalShipping || 0)}
            </span>
          </div>

          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">
              Tax {order.taxesIncluded && "(included)"}
            </span>
            <span className="text-foreground">
              {formatCurrency(order.totalTax || 0)}
            </span>
          </div>
        </div>

        <Separator />

        {/* Total, in the tinted box both checkouts give it. The same figure
            under the same heading was a plain row here and a bordered panel
            two screens earlier, which read as two different totals. */}
        <div className="flex justify-between items-center p-4 rounded-xl bg-primary/5 border border-primary/20">
          <span className="font-bold text-lg">Total</span>
          <span className="text-2xl font-bold text-foreground">
            {formatCurrency(order.total || 0)}
          </span>
        </div>

        {/* Continue Shopping Button. No divider or extra padding here: the
            CardContent's space-y-3 supplies the gap, same as every other
            section of the card. */}
        <div>
          <Button asChild className="w-full">
            <Link to="/products">
              Continue Shopping
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
