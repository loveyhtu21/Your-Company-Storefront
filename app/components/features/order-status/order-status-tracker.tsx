"use client";

import { cn } from "~/lib/utils";

interface OrderStatusTrackerProps {
  status?: string;
  paymentFailed?: boolean;
  fulfillmentStatus?: string;
  isDraft?: boolean;
  draftStatus?: string;
  destinationType?: string;
}

const SHIP_STEPS = [
  { id: 1, label: "Order Confirmed" },
  { id: 2, label: "Shipped" },
  { id: 3, label: "Order Fulfilled" },
];

const PICKUP_STEPS = [
  { id: 1, label: "Order Confirmed" },
  { id: 2, label: "Ready for Pickup" },
  { id: 3, label: "Order Fulfilled" },
];

export function OrderStatusTracker({
  status,
  paymentFailed,
  fulfillmentStatus,
  isDraft,
  draftStatus,
  destinationType,
}: OrderStatusTrackerProps) {
  const isPickup = destinationType === "pick_up";
  const steps = isPickup ? PICKUP_STEPS : SHIP_STEPS;

  // A draft is not an order yet: it becomes one when it is paid (or the store
  // promotes it). Until then nothing has been confirmed, so no step lights up.
  // Step 1 used to be green unconditionally, so a draft whose card had just
  // been declined read "Order Confirmed" right above "Payment failed".
  const isPlaced = !isDraft || draftStatus === "ordered";

  let currentStep = isPlaced ? 1 : 0;

  // A delivery method is set the moment the cart is built, so it says nothing
  // about progress. Step 2 only lights up once the order has actually been
  // placed and the payment has not been declined — otherwise a draft with a
  // failed card still read as "Ready for Pickup".
  if (
    isPlaced &&
    !paymentFailed &&
    (destinationType === "ship" || destinationType === "pick_up")
  ) {
    currentStep = 2;
  }

  if (fulfillmentStatus === "fulfilled" || status === "fulfilled") {
    currentStep = 3;
  }

  return (
    // Vertical padding is ON TOP OF the parent's gap, not instead of it: the
    // card's CardContent is space-y-6, so the stepper already has 24px above
    // and below it. py-6 added another 24px at each end, leaving ~48px of dead
    // space around a ~56px tall element. py-2 lands at 32px — still a little
    // more air than a plain section break, without the hole.
    //
    // The horizontal padding has to clear the END LABELS, not the circles.
    // First and last circles sit only 24px into the row, and the labels are
    // whitespace-nowrap centred on them, so each end label overflows the row
    // by about half its own width minus 24px (~26px for "Order Confirmed").
    // px-8 was less than that overflow, so the outer labels spilled to the
    // very edge of the card. px-12/px-16 keeps them clear of it.
    <div className="hidden sm:block pt-1 sm:px-12 lg:px-16">
      <div className="flex min-w-full">
        {steps.map((step, index) => {
          // Completed steps include all steps UP TO current step
          const isCompleted = index < currentStep;
          const isCurrent = index === currentStep - 1;
          const isLast = index === steps.length - 1;
          const segmentCompleted = index + 1 < currentStep;

          return (
            <div
              key={step.id}
              className={cn("relative", isLast ? "shrink-0" : "flex-1")}
            >
              {/* Line segment — runs between the two circle columns, leaving an
                  equal gap at each end. sm:left-12 is the full width of this
                  step's w-12 column, and right-0 is the step's right edge,
                  which is exactly where the next column starts. The circle is
                  w-8 centred in that w-12 column, so it stops 8px inside each
                  column edge — which is what makes both gaps 8px. Changing the
                  column or circle width breaks that symmetry. */}
              {!isLast && (
                <div className="absolute top-4 left-8 sm:left-12 right-0 h-[2px]">
                  <div className="absolute inset-0 bg-muted-foreground/20" />
                  {segmentCompleted && (
                    <div className="absolute inset-0 bg-emerald-600 dark:bg-emerald-500" />
                  )}
                </div>
              )}

              {/* Circle + Label stacked and centered under pill */}
              <div className="relative z-10 flex flex-col items-center w-8 sm:w-12">
                <div
                  className={cn(
                    "flex items-center justify-center w-8 h-8 rounded-full border-2 shrink-0 transition-all duration-300",
                    isCompleted
                      ? "bg-emerald-600 border-emerald-600 text-white dark:bg-emerald-500 dark:border-emerald-500 dark:text-black"
                      : "bg-card border-muted-foreground/30 text-muted-foreground"
                  )}
                >
                  <span className="text-xs font-semibold">{step.id}</span>
                </div>

                <span
                  className={cn(
                    "mt-2 text-xs font-medium text-center whitespace-nowrap",
                    isCompleted || isCurrent
                      ? "text-foreground"
                      : "text-muted-foreground"
                  )}
                >
                  {step.label}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
