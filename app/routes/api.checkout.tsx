import type { Route } from "./+types/api.checkout";
import { makeAbsoluteUrl } from "~/lib/url.server";
import { addCustomerAddress, addStripePayment, createApiClient, createNorthCheckoutSession, getCart, getCheckoutOptions, getMe, placeOrder, requestQuote, updateCartCheckout } from "~/lib/rest/api.server";
import { getTokenFromSession } from "~/lib/session.server";
import { type JsonBody } from "~/lib/json";

function transformCartPhotoUrls(cart: any) {
  if (!cart?.lineItems) return cart;
  for (const item of cart.lineItems) {
    if (item.variant?.mainPhoto) {
      item.variant.mainPhoto.thumbUrl = makeAbsoluteUrl(item.variant.mainPhoto.thumbUrl);
      item.variant.mainPhoto.url = makeAbsoluteUrl(item.variant.mainPhoto.url);
    }
  }
  return cart;
}

export async function action({ request }: Route.ActionArgs) {
  try {
    const token = await getTokenFromSession(request);
    const data = await request.json<JsonBody>();
    const { intent } = data;

    // Some intents are publicly accessible for shared payment links so users
    // don't need to log in to complete checkout. The backend mutations still
    // enforce auth for the cart-checkout path (no salesOrderId) via
    // check_authentication!, so whitelisting the North intents here only opens
    // the shared-link path (salesOrderId present).
    const publicIntents = ["placeDraftOrder", "createNorthSession", "placeOrderNorth"];
    if (!token && !publicIntents.includes(intent)) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Use authenticated client when token is available, otherwise use public client
    const client = await createApiClient(request);

    switch (intent) {
      case "getCheckoutData": {
        const queries = [
          getMe(client),
          getCheckoutOptions(client, { destinationAddressId: data.destinationAddressId }),
        ];
        if (data.includeCart) {
          queries.push(getCart(client));
        }

        const results = await Promise.all(queries);
        const [meResult, optionsResult] = results;
        const cartResult = data.includeCart ? results[2] : null;

        const criticalError = meResult.error || optionsResult.error || cartResult?.error;
        if (criticalError) {
          return Response.json(
            { error: criticalError.message, apiError: criticalError },
            { status: criticalError.status }
          );
        }

        return Response.json({
          me: meResult.data,
          checkoutOptions: optionsResult.data,
          ...(cartResult && { cart: transformCartPhotoUrls(cartResult.data) }),
        });
      }

      case "updateCart": {
        const result = await updateCartCheckout(client, {
          destinationType: data.destinationType,
          locationId: data.locationId,
          destinationAddressId: data.destinationAddressId,
          shippingRateId: data.shippingRateId,
        });

        if (result.error) {
          return Response.json(
            { error: result.error.message, apiError: result.error },
            { status: result.error.status }
          );
        }

        return Response.json({
          cart: transformCartPhotoUrls(result.data?.cart),
          salesOrder: result.data?.orderPreview,
          paymentIntentClientSecret: result.data?.paymentIntentClientSecret,
          customerSessionClientSecret: result.data?.customerSessionClientSecret,
        });
      }

      case "addAddress": {
        const result = await addCustomerAddress(client, {
          address1: data.address1,
          address2: data.address2,
          city: data.city,
          state: data.state,
          zipCode: data.zipCode,
          countryCode: data.countryCode || "US",
          name: data.name,
        });

        if (result.error) {
          console.error("[API Checkout] Error adding address:", result.error);
          return Response.json(
            { error: result.error.message, apiError: result.error },
            { status: result.error.status }
          );
        }

        return Response.json({ address: result.data });
      }

      case "placeOrder": {
        // Cart checkout + credit terms → unified placeOrder (no salesOrderId,
        // so the server materializes the draft from the cart).
        const result = await placeOrder(client, {
          payWithTerms: data.payWithTerms ?? true,
        });

        if (result.error) {
          return Response.json(
            { error: result.error.message, apiError: result.error },
            { status: result.error.status }
          );
        }

        return Response.json({
          salesOrder: result.data?.salesOrder,
          cart: transformCartPhotoUrls(result.data?.cart),
        });
      }

      case "requestQuote": {
        const result = await requestQuote(client);

        if (result.error) {
          console.error("[API Checkout] Error requesting quote:", result.error);
          return Response.json(
            { error: result.error.message, apiError: result.error },
            { status: result.error.status }
          );
        }

        return Response.json({
          salesOrder: result.data?.salesOrder,
          cart: result.data?.cart,
        });
      }

      case "placeDraftOrder": {
        const orderId = data.orderId;
        if (!orderId) {
          return Response.json({ error: "Order ID is required" }, { status: 400 });
        }

        // Existing draft / shared payment link + credit terms → unified placeOrder.
        const result = await placeOrder(client, {
          salesOrderId: orderId,
          payWithTerms: data.payWithTerms ?? true,
          orderAccessToken: data.orderAccessToken ?? null,
        });

        if (result.error) {
          console.error("[API Checkout] Error paying for draft order:", result.error);
          return Response.json(
            { error: result.error.message, apiError: result.error },
            { status: result.error.status }
          );
        }

        return Response.json({
          salesOrder: result.data?.salesOrder,
          payment: result.data?.payment,
          success: true,
        });
      }

      case "createNorthSession": {
        // salesOrderId is optional: present for an existing draft / shared
        // payment link, omitted for cart checkout (server uses the cart total).
        const result = await createNorthCheckoutSession(client, {
          salesOrderId: data.salesOrderId ?? null,
          orderAccessToken: data.orderAccessToken ?? null,
        });

        if (result.error) {
          return Response.json(
            { error: result.error.message, apiError: result.error },
            { status: result.error.status }
          );
        }

        return Response.json({
          token: result.data?.token,
        });
      }

      case "placeOrderNorth": {
        // North charged the card in the browser via checkout.submit(); here the
        // server verifies the session (PaymentMethods::North#create_transaction
        // reads cardToken as the North session token and calls session_status)
        // and promotes the draft to an order on approval. salesOrderId is
        // omitted for cart checkout — placeOrder materializes the draft from
        // the visitor's cart (same dual-source rule as the session mutation).
        const result = await placeOrder(client, {
          salesOrderId: data.salesOrderId ?? null,
          paymentMethodId: data.paymentMethodId,
          cardToken: data.cardToken, // North Embedded Checkout session token
          // Saved-card (card-on-file) charge via token/sale — no session token.
          customerPaymentMethodId: data.customerPaymentMethodId ?? null,
          // Opt the freshly-charged card into the customer vault.
          savePaymentData: data.savePaymentData ?? false,
          // A payment link's order access token, for a visitor not signed in.
          orderAccessToken: data.orderAccessToken ?? null,
        });

        if (result.error) {
          return Response.json(
            { error: result.error.message, apiError: result.error },
            { status: result.error.status }
          );
        }

        return Response.json({
          salesOrder: result.data?.salesOrder,
          payment: result.data?.payment,
          success: true,
        });
      }

      case "processStripePayment": {
        const result = await addStripePayment(client, {
          paymentIntentClientSecret: data.paymentIntentClientSecret,
        });

        if (result.error) {
          return Response.json(
            { error: result.error.message, apiError: result.error },
            { status: result.error.status }
          );
        }

        return Response.json({
          payment: result.data?.payment,
          salesOrder: result.data?.salesOrder,
          cart: transformCartPhotoUrls(result.data?.cart),
        });
      }

      default:
        return Response.json({ error: "Invalid intent" }, { status: 400 });
    }
  } catch (error: any) {
    console.error("[API Checkout] Error:", {
      message: error?.message,
      name: error?.name,
      stack: error?.stack,
    });
    return Response.json(
      { error: error?.message || "An error occurred" },
      { status: 500 }
    );
  }
}
