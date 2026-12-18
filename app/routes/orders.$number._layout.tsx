import { Outlet } from "react-router";
import type { Route } from "./+types/orders.$number._layout";
import { makeAbsoluteUrl } from "~/lib/url.server";
import { getBrandLogoUrl, getBrandStoreName } from "~/lib/brand";
import { getSession } from "~/lib/session.server";
import { getBrandName } from "~/lib/seo/brand";
import { createApiClient, getAccount, getMyOrder, getMyOrders } from "~/lib/rest/api.server";

export function meta({ data, matches }: Route.MetaArgs) {
  const brand = getBrandName(matches);
  const order = data?.order;
  const isDraft = data?.isDraftOrder;
  const prefix = isDraft ? "Quote" : "Order";
  const displayTitle = order?.formattedNumber
    ? `${prefix} ${order.formattedNumber}`
    : order?.number
      ? `${prefix} #${order.number}`
      : order?.id
        ? `${prefix} ${order.id.slice(0, 8)}`
        : `${prefix} Details`;
  return [
    { title: `${displayTitle} | ${brand}` },
    { name: "description", content: `View ${prefix.toLowerCase()} details` },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const session = await getSession(request);
  const client = await createApiClient(request);
  const isDev = process.env.NODE_ENV !== "production";

  const paramValue = params.number;
  const orderNumber = parseInt(paramValue, 10);
  const isNumeric = !isNaN(orderNumber) && String(orderNumber) === paramValue;
  const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(paramValue);

  // Extract numeric portion from formatted numbers (e.g. "D226" -> 226)
  const numericPortion = !isNumeric && !isUUID
    ? parseInt(paramValue.replace(/^[A-Za-z-]+/, ""), 10)
    : NaN;
  const hasNumericPortion = !isNaN(numericPortion);

  try {
    const accountResult = await getAccount(client);

    let order: any = null;
    let orderError: string | null = null;
    let isDraftOrder = false;

    if (accountResult.error) {
      console.error("Failed to load account:", accountResult.error);
    }

    if (session?.token) {
      const orderResult = await getMyOrder(client, {
        ids: isUUID ? [paramValue] : [],
        numbers: isNumeric
          ? [orderNumber]
          : (hasNumericPortion ? [numericPortion] : []),
        searchText: (!isNumeric && !isUUID) ? paramValue : "",
        first: 20,
        after: "",
      });

      if (orderResult.error) {
        orderError = orderResult.error.message;
      }

      const orders = orderResult.data || [];

      order = orders.find((o: any) => {
        if (isUUID) return o.id === paramValue;
        if (isNumeric) return o.number === orderNumber;
        return (
          o.formattedNumber === paramValue ||
          o.formattedNumber?.toLowerCase() === paramValue.toLowerCase()
        );
      }) || null;

      if (order?.isDraft) {
        isDraftOrder = true;
      }

      // Fallback: search all orders if not found
      if (!order) {
        const draftResult = await getMyOrders(client, { first: 100 });

        if (draftResult.error) {
          console.error("Failed to load draft orders:", draftResult.error);
        }

        const allOrders = draftResult.data?.items || [];
        const matchedOrder = allOrders.find((d: any) =>
          d.id === paramValue ||
          d.formattedNumber === paramValue ||
          d.formattedNumber?.toLowerCase() === paramValue.toLowerCase() ||
          (isNumeric && d.number === orderNumber)
        );

        if (matchedOrder) {
          const fullResult = await getMyOrder(client, {
            ids: [matchedOrder.id],
            numbers: [],
            searchText: "",
            first: 1,
            after: "",
          });

          if (fullResult.error) {
            console.error("Failed to load full order:", fullResult.error);
          }

          const fullOrders = fullResult.data || [];
          order = fullOrders[0] || matchedOrder;
          if (order?.isDraft) {
            isDraftOrder = true;
          }
        }
      }
    }

    // Process line item image URLs
    if (order?.lineItems) {
      order = {
        ...order,
        lineItems: order.lineItems.map((item: any) => ({
          ...item,
          variant: item.variant ? {
            ...item.variant,
            mainPhoto: item.variant.mainPhoto ? {
              ...item.variant.mainPhoto,
              thumbUrl: makeAbsoluteUrl(item.variant.mainPhoto.thumbUrl),
              url: makeAbsoluteUrl(item.variant.mainPhoto.url),
            } : null,
          } : item.variant,
        })),
      };
    }

    return {
      account: {
        name: getBrandStoreName(),
        logoUrl: getBrandLogoUrl(),
        stripeConnectedAccountId: accountResult.data?.stripeConnectedAccountId,
      },
      user: session?.user || null,
      isAuthenticated: !!session?.token,
      order,
      isDraftOrder,
      orderError: isDev ? orderError : null,
      apiError: isDev && accountResult.error ? accountResult.error : undefined,
    };
  } catch (error: any) {
    return {
      account: null,
      user: null,
      isAuthenticated: false,
      order: null,
      isDraftOrder: false,
      orderError: isDev ? (error?.message || "Failed to load page") : null,
    };
  }
}

// Layout component - just renders outlet for child routes
export default function OrderLayout() {
  return <Outlet />;
}
