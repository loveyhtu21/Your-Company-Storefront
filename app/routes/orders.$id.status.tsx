import type { Route } from "./+types/orders.$id.status";
import { makeAbsoluteUrl } from "~/lib/url.server";
import { getSession } from "~/lib/session.server";
import { OrderStatusPage } from "~/components/features/order-status";
import { getBrandName } from "~/lib/seo/brand";
import { createApiClient, getAccount, getSalesOrder } from "~/lib/rest/api.server";

export function meta({ data, matches }: Route.MetaArgs) {
  const brand = getBrandName(matches);
  const order = data?.order;
  const displayTitle = order?.formattedNumber
    ? `Order ${order.formattedNumber}`
    : order?.number
      ? `Order #${order.number}`
      : "Order Status";
  return [
    { title: `${displayTitle} | ${brand}` },
    { name: "description", content: "Track your order status and delivery" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const orderId = params.id;
  const url = new URL(request.url);
  const paymentSuccess = url.searchParams.get("payment") === "success";
  const fromQuotes = url.searchParams.get("from") === "quotes";
  const session = await getSession(request);
  const isAuthenticated = !!session?.token;

  // The signed-in shopper's own order, or the one a payment link's access
  // token (?t=) opens.
  const client = await createApiClient(request);

  const [orderResult, accountResult] = await Promise.all([
    getSalesOrder(client, { id: orderId }),
    getAccount(client),
  ]);

  if (orderResult.error) {
    // paymentSuccess rides through: a card payment on an id-only legacy link
    // (no ?t=) settles the order, the API then closes the id, and this very
    // fetch answers 404 — the page must still confirm the payment.
    return {
      order: null,
      error: orderResult.error.message,
      paymentSuccess,
      fromQuotes,
      isAuthenticated,
      apiError: orderResult.error,
    };
  }

  if (accountResult.error) {
    console.error("Failed to load account:", accountResult.error);
  }

  const order = orderResult.data;

  if (!order) {
    return {
      order: null,
      error: "Order not found",
      paymentSuccess,
      fromQuotes,
      isAuthenticated,
    };
  }

  if (order.lineItems) {
    order.lineItems = order.lineItems.map((item: any) => ({
      ...item,
      variant: item.variant
        ? {
            ...item.variant,
            mainPhoto: item.variant.mainPhoto
              ? {
                  ...item.variant.mainPhoto,
                  thumbUrl: makeAbsoluteUrl(item.variant.mainPhoto.thumbUrl),
                  url: makeAbsoluteUrl(item.variant.mainPhoto.url),
                }
              : null,
          }
        : item.variant,
    }));
  }

  return {
    order,
    error: null,
    paymentSuccess,
    fromQuotes,
    isAuthenticated,
  };
}

export default function OrderStatusRoute({ loaderData }: Route.ComponentProps) {
  const { order, error, paymentSuccess, fromQuotes, isAuthenticated } = loaderData;

  return (
    <OrderStatusPage order={order} error={error} paymentSuccess={paymentSuccess} hideProgressBar={fromQuotes} showBackToOrders={isAuthenticated} />
  );
}
