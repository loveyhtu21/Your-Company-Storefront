import { PaymentElement } from "@stripe/react-stripe-js";
import type { StripePaymentElementChangeEvent } from "@stripe/stripe-js";
import { useBrandOptional } from "~/components/providers/brand-provider";

interface PaymentFormProps {
  className?: string;
  customerEmail?: string;
  accountName?: string;
  onChange?: (event: StripePaymentElementChangeEvent) => void;
}

/**
 * Stripe PaymentElement wrapper
 * Renders the Stripe payment form with card input, saved cards, and wallet options
 */
export function PaymentForm({ className, customerEmail, accountName, onChange }: PaymentFormProps) {
  const brand = useBrandOptional();
  const businessName = accountName || brand?.name || "Storefront";

  return (
    <div className={className}>
      <PaymentElement
        id="payment-element"
        onChange={onChange}
        options={{
          layout: {
            type: "accordion",
            defaultCollapsed: false,
            radios: true,
            spacedAccordionItems: true,
          },
          // Enable wallet payment methods (Apple Pay, Google Pay, Link)
          wallets: {
            applePay: "auto",
            googlePay: "auto",
          },
          // Pre-fill billing details if customer email is available
          defaultValues: customerEmail
            ? {
                billingDetails: {
                  email: customerEmail,
                },
              }
            : undefined,
          // Business name for display
          business: {
            name: businessName,
          },
          // Show saved payment methods prominently
          paymentMethodOrder: ["card", "apple_pay", "google_pay", "link"],
        }}
      />
    </div>
  );
}
