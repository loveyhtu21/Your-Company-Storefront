import { ExpressCheckoutElement } from "@stripe/react-stripe-js";
import type { StripeExpressCheckoutElementClickEvent } from "@stripe/stripe-js";

interface ExpressCheckoutProps {
  className?: string;
  onReady?: () => void;
}

/**
 * Stripe Express Checkout Element wrapper
 * Renders Apple Pay, Google Pay, and Link buttons at the top of checkout
 */
export function ExpressCheckout({ className, onReady }: ExpressCheckoutProps) {
  const handleClick = (event: StripeExpressCheckoutElementClickEvent) => {
    // Resolve the event to allow the payment sheet to appear
    event.resolve();
  };

  const handleConfirm = async () => {
    // The payment is handled by the parent component through confirmPayment
    // This is called when user completes the express checkout flow
  };

  return (
    <div className={className}>
      <ExpressCheckoutElement
        options={{
          buttonType: {
            applePay: "plain",
            googlePay: "plain",
          },
          buttonTheme: {
            applePay: "white-outline",
            googlePay: "white",
          },
          buttonHeight: 48,
          layout: {
            maxColumns: 2,
            maxRows: 1,
            overflow: "never",
          },
        }}
        onClick={handleClick}
        onConfirm={handleConfirm}
        onReady={onReady}
      />
    </div>
  );
}
