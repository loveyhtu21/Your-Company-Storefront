import type { Route } from "./+types/api.cart";
import { getSession } from "~/lib/session.server";
import { addCartItem, createApiClient, emptyCart, getCart, removeCartItem, updateCartItem } from "~/lib/rest/api.server";
import { type JsonBody } from "~/lib/json";

// GET /api/cart - Fetch current cart
export async function loader({ request }: Route.LoaderArgs) {
  const session = await getSession(request);
  const token = session?.token;

  if (!token) {
    return Response.json({ items: [], message: "Not authenticated" });
  }

  const client = await createApiClient(request);

  const result = await getCart(client);

  if (result.error) {
    return Response.json(
      { 
        error: result.error.message,
        apiError: result.error,
      },
      { status: result.error.status }
    );
  }

  const cart = result.data;

  return Response.json({
    id: cart?.id,
    items:
      cart?.lineItems?.map((item: any) => ({
        cartLineItemId: item.id,
        variantId: item.variant?.id,
        name: item.variant?.product?.title || "Unknown",
        sku: item.variant?.sku,
        price: item.variant?.price || 0,
        quantity: item.quantity,
        stock: item.variant?.inventoryAvailable || 0,
        imageUrl: item.variant?.mainPhoto?.thumbUrl,
        options: item.variant?.options,
      })) || [],
  });
}

// POST /api/cart - Cart actions (add, update, remove, clear)
export async function action({ request }: Route.ActionArgs) {
  const session = await getSession(request);
  const token = session?.token;

  let body, intent, data;
  try {
    body = await request.json<JsonBody>();
    intent = body.intent;
    data = body;
    delete data.intent;
  } catch (parseError: any) {
    console.error("Failed to parse request body:", parseError);
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  // For local cart operations (unauthenticated), just return success
  // The actual state is managed client-side in Zustand
  if (!token) {
    return Response.json({
      success: true,
      message: "Cart updated locally",
      local: true,
    });
  }

  const client = await createApiClient(request);

  switch (intent) {
    case "add": {
      const result = await addCartItem(client, {
        variantId: data.variantId,
        quantity: data.quantity || 1,
      });

      if (result.error) {
        return Response.json(
          { error: result.error.message, apiError: result.error },
          { status: result.error.status }
        );
      }

      return Response.json({
        success: true,
        cartItem: result.data,
      });
    }

    case "update": {
      const result = await updateCartItem(client, {
        cartLineItemId: data.cartLineItemId || null,
        variantId: data.variantId,
        quantity: data.quantity,
      });

      if (result.error) {
        return Response.json(
          { error: result.error.message, apiError: result.error },
          { status: result.error.status }
        );
      }

      return Response.json({
        success: true,
        cartItem: result.data,
      });
    }

    case "remove": {
      const result = await removeCartItem(client, {
        cartLineItemId: data.cartLineItemId || null,
        variantId: data.variantId,
      });

      if (result.error) {
        return Response.json(
          { error: result.error.message, apiError: result.error },
          { status: result.error.status }
        );
      }

      return Response.json({
        success: true,
        removed: result.data,
      });
    }

    case "clear": {
      const result = await emptyCart(client);

      if (result.error) {
        return Response.json(
          { error: result.error.message, apiError: result.error },
          { status: result.error.status }
        );
      }

      return Response.json({
        success: true,
        cleared: result.data,
      });
    }

    default:
      return Response.json({ error: "Invalid intent" }, { status: 400 });
  }
}
