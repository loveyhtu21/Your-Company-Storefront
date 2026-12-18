"use client";

import { Package } from "@phosphor-icons/react";
import { Card, CardContent } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";

interface TrackingInfoProps {
  fulfillmentStatus?: string;
  shippingDescription?: string;
}

export function TrackingInfo({
  fulfillmentStatus,
  shippingDescription,
}: TrackingInfoProps) {
  // Map fulfillment status to display status
  const getShippingStatus = () => {
    switch (fulfillmentStatus) {
      case "fulfilled":
        return "Shipped";
      case "partially_fulfilled":
        return "Partially Shipped";
      case "scheduled":
        return "Scheduled for Shipment";
      default:
        return "In Transit";
    }
  };

  return (
    <div className="space-y-4">
      <h3 className="text-base font-medium text-foreground">
        Tracking Information
      </h3>

      <Card className="border-border bg-muted/30">
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <Package className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <p className="font-medium text-foreground">{getShippingStatus()}</p>
                <Badge
                  variant="outline"
                  className="border-emerald-600/25 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-300"
                >
                  {fulfillmentStatus === "fulfilled" ? "Delivered" : "In Transit"}
                </Badge>
              </div>
              {shippingDescription && (
                <p className="mt-0.5 text-sm text-muted-foreground">{shippingDescription}</p>
              )}
            </div>
          </div>

          {/* Placeholder for tracking number - would be populated from API */}
          <div className="pt-3 border-t border-border">
            <p className="text-sm text-muted-foreground mb-2">
              Tracking details will be available here once the carrier provides tracking information.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
