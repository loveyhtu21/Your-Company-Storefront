import type { Route } from "./+types/api.cart.sync";
import { getSession } from "~/lib/session.server";
import {
  fetchServerCart,
  mergeCartsServerPriority,
  addItemToServerCart,
} from "~/lib/cart-sync.server";
import type { CartItem } from "~/lib/types";
import { createApiClient } from "~/lib/rest/api.server";
import { type JsonBody } from "~/lib/json";

/**
 * POST /api/cart/sync
 * 
 * Syncs local cart with server cart using SERVER-PRIORITY merge:
 * 1. Fetches current server cart
 * 2. For items that exist on server: KEEP server quantity (no doubling)
 * 3. For items only in local cart: ADD to server cart
 * 4. Returns merged cart
 * 
 * This prevents the duplication bug where quantities would double
 * when merging local + server carts additively.
 */
export async function action({ request }: Route.ActionArgs) {
  const session = await getSession(request);

  if (!session?.token) {
    return Response.json(
      { error: "Not authenticated", items: [] },
      { status: 401 }
    );
  }

  try {
    const body = await request.json<JsonBody>();
    const localItems: CartItem[] = body.items || [];

    // Fetch server cart
    const apiClient = await createApiClient(request);
    const serverItems = await fetchServerCart(apiClient);

    // Create a set of server variant IDs for quick lookup
    const serverVariantIds = new Set(serverItems.map(item => item.variantId));

    // Find local items that DON'T exist on server (truly new items)
    const newLocalItems = localItems.filter(
      item => !serverVariantIds.has(item.variantId)
    );

    // Only add truly new items to server (prevents doubling)
    if (newLocalItems.length > 0) {
      // Add new items in parallel
      const addPromises = newLocalItems.map(item =>
        addItemToServerCart(apiClient, item.variantId, item.quantity)
      );
      
      await Promise.allSettled(addPromises);
    }

    // Re-fetch server cart to get updated items with server-assigned cartLineItemId
    // This is critical so the client receives correct IDs for update/remove operations
    const updatedServerItems = await fetchServerCart(apiClient);

    // Merge using server priority (server quantities win for existing items)
    const mergedItems = mergeCartsServerPriority(newLocalItems, updatedServerItems);

    // Calculate totals
    const totalItems = mergedItems.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = mergedItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

    return Response.json({
      success: true,
      items: mergedItems,
      totalItems,
      subtotal,
      isEmpty: mergedItems.length === 0,
    });
  } catch (error) {
    console.error("Cart sync error:", error);
    return Response.json(
      { error: "Failed to sync cart", items: [] },
      { status: 500 }
    );
  }
}

/**
 * GET /api/cart/sync
 * 
 * Just fetches the server cart (no merge)
 */
export async function loader({ request }: Route.LoaderArgs) {
  const session = await getSession(request);

  if (!session?.token) {
    return Response.json({ items: [], totalItems: 0, subtotal: 0, isEmpty: true });
  }

  try {
    const apiClient = await createApiClient(request);
    const serverItems = await fetchServerCart(apiClient);

    const totalItems = serverItems.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = serverItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

    return Response.json({
      items: serverItems,
      totalItems,
      subtotal,
      isEmpty: serverItems.length === 0,
    });
  } catch (error) {
    console.error("Cart fetch error:", error);
    return Response.json({ items: [], totalItems: 0, subtotal: 0, isEmpty: true });
  }
}
