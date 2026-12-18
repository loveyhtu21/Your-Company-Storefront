import type { Route } from "./+types/stripe.redirect";
import { redirect } from "react-router";
import { addStripePayment, createApiClient } from "~/lib/rest/api.server";

export async function loader({ request }: Route.LoaderArgs) {
  // Process payment server-side and redirect to appropriate page
  const url = new URL(request.url);
  const paymentIntentClientSecret = url.searchParams.get("payment_intent_client_secret");

  if (!paymentIntentClientSecret) {
    // No payment info - redirect to generic payment failed page
    return redirect("/payment-failed");
  }

  // Create client without token - payment works for public access
  const client = await createApiClient(request, { anonymous: true });

  const result = await addStripePayment(client, { paymentIntentClientSecret });

  if (result.error) {
    console.error("[StripeRedirect] Payment error:", result.error);
    return redirect("/payment-failed");
  }

  const salesOrder = result.data?.salesOrder;

  if (salesOrder?.id) {
    // Payment successful - redirect to order status page. A payment link's
    // access token (?t=, carried through Stripe's return URL) keeps it open
    // for a visitor who is not signed in. payment=success tells the status
    // page the payment went through: an id-only legacy link (no ?t=) stops
    // opening the order once the card payment settles it, and the page then
    // confirms the payment instead of reporting the order missing.
    const accessToken = url.searchParams.get("t");
    const params = new URLSearchParams({ payment: "success" });
    if (accessToken) params.set("t", accessToken);
    return redirect(`/orders/${salesOrder.id}/status?${params.toString()}`);
  }

  // Payment not completed - redirect to failed page
  return redirect("/payment-failed");
}

// No component needed - this route only handles redirects
export default function StripeRedirect() {
  return null;
}
