import type { ApiClient } from "~/lib/rest/api.server";
import { makeAbsoluteUrl } from "~/lib/url.server";
import type { CartItem } from "~/lib/types";
import { getCart, addCartItem, emptyCart } from "~/lib/rest/api.server";

/**
 * Server-side cart types
 */
type AvailabilityStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

interface ServerCartLineItem {
  id: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  variant: {
    id: string;
    sku?: string;
    inventoryAvailable: number;
    availability?: AvailabilityStatus;
    canBeShipped?: boolean;
    price: number;
    product?: {
      title: string;
    };
    mainPhoto?: {
      thumbUrl?: string;
      url?: string;
    };
    options?: string[];
  };
}

interface ServerCart {
  id: string;
  totalItems: number;
  subtotal: number;
  lineItems: ServerCartLineItem[];
}

/**
 * Fetch the user's cart from the server
 */
export async function fetchServerCart(token: ApiClient): Promise<CartItem[]> {
  const client = token;

  const result = await getCart(client);

  if (result.error) {
    console.error("Error fetching server cart:", result.error);
    return [];
  }

  const serverCart: ServerCart = result.data;
  if (!serverCart?.lineItems) {
    return [];
  }

  // Transform server cart items to our CartItem format
  return serverCart.lineItems.map((item): CartItem => ({
    cartLineItemId: item.id,
    variantId: item.variant.id,
    name: item.variant.product?.title || "Unknown Product",
    sku: item.variant.sku || "",
    price: item.unitPrice,
    quantity: item.quantity,
    stock: item.variant.inventoryAvailable,
    availability: item.variant.availability,
    canBeShipped: item.variant.canBeShipped,
    imageUrl: makeAbsoluteUrl(item.variant.mainPhoto?.url || item.variant.mainPhoto?.thumbUrl) || undefined,
    options: item.variant.options,
  }));
}

/**
 * Merge local cart with server cart
 * Server items take priority for quantities, but we keep unique local items
 */
export function mergeCartsServerPriority(
  localItems: CartItem[],
  serverItems: CartItem[]
): CartItem[] {
  const mergedMap = new Map<string, CartItem>();

  // Add server items first (priority)
  for (const item of serverItems) {
    mergedMap.set(item.variantId, item);
  }

  // Add local items that don't exist on server
  for (const item of localItems) {
    if (!mergedMap.has(item.variantId)) {
      mergedMap.set(item.variantId, item);
    }
  }

  return Array.from(mergedMap.values());
}

/**
 * Merge local cart with server cart (additive - combines quantities)
 */
export function mergeCartsAdditive(
  localItems: CartItem[],
  serverItems: CartItem[]
): CartItem[] {
  const mergedMap = new Map<string, CartItem>();

  // Add server items first
  for (const item of serverItems) {
    mergedMap.set(item.variantId, { ...item });
  }

  // Add or merge local items
  for (const item of localItems) {
    const existing = mergedMap.get(item.variantId);
    if (existing) {
      // Combine quantities (capped at stock)
      existing.quantity = Math.min(
        existing.quantity + item.quantity,
        existing.stock || 99
      );
    } else {
      mergedMap.set(item.variantId, { ...item });
    }
  }

  return Array.from(mergedMap.values());
}

/**
 * Sync local cart items to server
 * This clears the server cart and adds all local items in parallel
 * 
 * Performance: Uses Promise.all for parallel execution instead of N+1 sequential calls
 */
export async function syncCartToServer(
  token: ApiClient,
  items: CartItem[]
): Promise<boolean> {
  const client = token;

  // First, clear the server cart
  const clearResult = await emptyCart(client);
  if (clearResult.error) {
    console.error("Error clearing server cart:", clearResult.error);
    return false;
  }

  // If no items to add, we're done
  if (items.length === 0) {
    return true;
  }

  // Add all items in parallel for better performance
  const addOperations = items.map(item =>
    addCartItem(client, {
      variantId: item.variantId,
      quantity: item.quantity,
    })
  );

  // Execute all add operations in parallel
  const results = await Promise.allSettled(addOperations);

  // Check for any failures
  const failures = results.filter(r => r.status === "rejected" || (r.status === "fulfilled" && r.value.error));
  if (failures.length > 0) {
    console.warn(`${failures.length}/${items.length} items failed to sync`);
    // Return true if at least some items synced successfully
    return failures.length < items.length;
  }

  return true;
}

/**
 * Add a single item to server cart
 */
export async function addItemToServerCart(
  token: ApiClient,
  variantId: string,
  quantity: number
): Promise<boolean> {
  const client = token;

  const result = await addCartItem(client, { variantId, quantity });

  if (result.error) {
    console.error("Error adding item to server cart:", result.error);
    return false;
  }

  return true;
}

/**
 * Clear the server cart
 */
export async function clearServerCart(token: ApiClient): Promise<boolean> {
  const client = token;

  const result = await emptyCart(client);

  if (result.error) {
    console.error("Error clearing server cart:", result.error);
    return false;
  }

  return true;
}
