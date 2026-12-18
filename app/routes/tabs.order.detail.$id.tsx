import type { Route } from "./+types/tabs.order.detail.$id";
import { redirect } from "react-router";

/**
 * The old storefront serves an order at `/tabs/order/detail/:id`, and that is
 * the path the back office writes into order confirmation emails and SMS
 * receipts (`CustomerMailer#add_attachment`). Those messages are sent, not
 * live: every one already in a customer's inbox carries the old path, and no
 * change on either side can reach them. An account that moves to this
 * storefront would answer them with a 404.
 *
 * So this app accepts the old path and redirects to its own order page. The
 * query string rides along, which keeps a payment link's `?t=` access token
 * working for a visitor who is not signed in.
 */
export function loader({ params, request }: Route.LoaderArgs) {
  const { search } = new URL(request.url);
  return redirect(`/orders/${params.id}/status${search}`);
}
