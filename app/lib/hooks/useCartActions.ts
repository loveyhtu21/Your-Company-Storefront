"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCartStore } from "~/lib/stores/cart";
import { useAuthStore } from "~/lib/stores/auth";
import { toast } from "sonner";
import { apiFetch } from "~/lib/api-client";
import type { CartItem } from "~/lib/types";
import { type JsonBody } from "~/lib/json";

/**
 * Unified hook for all cart operations with server sync
 * 
 * Features:
 * - Optimistic local updates with rollback on failure
 * - Automatic server sync for authenticated users
 * - Debounced quantity updates (300ms)
 * - Loading states per item
 * - Exponential backoff retry (max 3 attempts)
 * - Operation queue for sequential processing
 */

type CartOperation = {
  id: string;
  execute: () => Promise<void>;
};

// Retry configuration
const MAX_RETRIES = 3;
const INITIAL_RETRY_DELAY = 500; // ms

/**
 * Check if an error indicates the item was not found (already removed).
 * In this case we should NOT rollback since the desired state is achieved.
 */
function isNotFoundError(error: unknown): boolean {
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return msg.includes("not found") || 
           msg.includes("recordnotfound") ||
           msg.includes("does not exist");
  }
  return false;
}

/**
 * Sleep for a given number of milliseconds
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Execute a function with exponential backoff retry
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number = MAX_RETRIES,
  initialDelay: number = INITIAL_RETRY_DELAY
): Promise<T> {
  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (attempt < maxRetries) {
        // Exponential backoff: 500ms, 1000ms, 2000ms
        const delay = initialDelay * Math.pow(2, attempt);
        await sleep(delay);
      }
    }
  }

  throw lastError;
}

export function useCartActions() {
  const {
    items,
    addItem: storeAddItem,
    updateItemQuantity: storeUpdateQuantity,
    removeItem: storeRemoveItem,
    clearCart: storeClearCart,
    clearCartItems: storeClearCartItems,
    syncFromServer,
    setCartLineItemId,
  } = useCartStore();
  const { isAuthenticated } = useAuthStore();

  // Track loading state per variantId
  const [loadingItems, setLoadingItems] = useState<Set<string>>(new Set());

  // Debounce timers for quantity updates
  const debounceTimers = useRef<Map<string, NodeJS.Timeout>>(new Map());

  // Cleanup debounce timers on unmount to prevent orphaned callbacks
  useEffect(() => {
    return () => {
      debounceTimers.current.forEach(timer => clearTimeout(timer));
      debounceTimers.current.clear();
    };
  }, []);

  // Operation queue for sequential processing
  const operationQueue = useRef<CartOperation[]>([]);
  const isProcessingQueue = useRef(false);

  const setItemLoading = useCallback((variantId: string, loading: boolean) => {
    setLoadingItems(prev => {
      const next = new Set(prev);
      if (loading) {
        next.add(variantId);
      } else {
        next.delete(variantId);
      }
      return next;
    });
  }, []);

  const isItemLoading = useCallback((variantId: string) => {
    return loadingItems.has(variantId);
  }, [loadingItems]);

  /**
   * Process the operation queue sequentially
   */
  const processQueue = useCallback(async () => {
    if (isProcessingQueue.current) return;
    isProcessingQueue.current = true;

    while (operationQueue.current.length > 0) {
      const operation = operationQueue.current.shift();
      if (operation) {
        try {
          await operation.execute();
        } catch (error) {
          console.error(`Queue operation ${operation.id} failed:`, error);
        }
      }
    }

    isProcessingQueue.current = false;
  }, []);

  /**
   * Add an operation to the queue
   */
  const enqueueOperation = useCallback((id: string, execute: () => Promise<void>) => {
    operationQueue.current.push({ id, execute });
    processQueue();
  }, [processQueue]);

  /**
   * Sync a cart action to the server with retry
   */
  const syncToServer = useCallback(async (
    intent: "add" | "update" | "remove" | "clear",
    data?: { variantId?: string; quantity?: number; cartLineItemId?: string }
  ) => {
    if (!isAuthenticated) return { success: true, local: true };

    return withRetry(async () => {
      const response = await apiFetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ intent, ...data }),
      });

      if (!response.ok) {
        let errorMessage = "Cart sync failed";
        try {
          const error = await response.json<JsonBody>();
          errorMessage = error.error || errorMessage;
        } catch {
          errorMessage = `Server error: ${response.status}`;
        }
        throw new Error(errorMessage);
      }

      return await response.json<JsonBody>();
    });
  }, [isAuthenticated]);

  /**
   * Add item to cart with server sync and rollback on failure
   */
  const addItem = useCallback(async (item: CartItem) => {
    // Capture previous state for rollback
    const previousItems = useCartStore.getState().items;
    const existingItem = previousItems.find(i => i.variantId === item.variantId);
    const previousQuantity = existingItem?.quantity || 0;

    // Optimistic local update
    storeAddItem(item);

    // Sync to server if authenticated
    if (isAuthenticated) {
      setItemLoading(item.variantId, true);

      const operationId = `add-${item.variantId}-${Date.now()}`;
      enqueueOperation(operationId, async () => {
        try {
          const result = await syncToServer("add", {
            variantId: item.variantId,
            quantity: item.quantity,
          });

          // Update local item with the server-assigned cartLineItemId
          // so future remove/update operations use the correct ID.
          // Use setCartLineItemId instead of syncFromServer to avoid
          // resetting global isLoading state when multiple items are in flight.
          const serverLineItem = result?.cartItem?.cartLineItem;
          if (serverLineItem?.id) {
            setCartLineItemId(item.variantId, serverLineItem.id);
          }
        } catch (error) {
          // Rollback: restore previous quantity or remove if didn't exist
          if (previousQuantity > 0) {
            storeUpdateQuantity(item.variantId, previousQuantity);
          } else {
            storeRemoveItem(item.variantId);
          }
          toast.error("Failed to add item", {
            description: "The item couldn't be added. Please try again.",
          });
          throw error;
        } finally {
          setItemLoading(item.variantId, false);
        }
      });
    }
  }, [storeAddItem, storeUpdateQuantity, storeRemoveItem, isAuthenticated, syncToServer, setCartLineItemId, setItemLoading, enqueueOperation]);

  /**
   * Update item quantity with debouncing, server sync, and error handling
   *
   * NOTE: We intentionally do NOT rollback on failure. The optimistic update
   * keeps the UI responsive, and if the server fails, we show an error toast
   * but keep the user's intended quantity visible. This prevents the stale
   * closure bug where rapid quantity changes would cause incorrect rollbacks.
   */
  const updateItemQuantity = useCallback((variantId: string, quantity: number) => {
    // Optimistic local update immediately
    storeUpdateQuantity(variantId, quantity);

    // Clear existing debounce timer for this item
    const existingTimer = debounceTimers.current.get(variantId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    // Only sync to server if authenticated
    if (!isAuthenticated) return;

    // Set loading state
    setItemLoading(variantId, true);

    // Debounce server sync by 300ms
    const timer = setTimeout(() => {
      debounceTimers.current.delete(variantId);

      const operationId = `update-${variantId}-${Date.now()}`;
      enqueueOperation(operationId, async () => {
        try {
          // Get the current item to access cartLineItemId
          const currentItems = useCartStore.getState().items;
          const currentItem = currentItems.find(i => i.variantId === variantId);

          if (quantity <= 0) {
            await syncToServer("remove", {
              cartLineItemId: currentItem?.cartLineItemId,
              variantId
            });
          } else {
            await syncToServer("update", {
              cartLineItemId: currentItem?.cartLineItemId,
              variantId,
              quantity
            });
          }
        } catch (error) {
          // If quantity <= 0 (remove) and item is already gone on server,
          // the desired state is achieved - no error needed.
          if (quantity <= 0 && isNotFoundError(error)) {
            return;
          }
          // Show error but don't rollback - user keeps their intended quantity
          toast.error("Failed to save quantity", {
            description: "Your change may not be saved. Please try again or refresh.",
          });
          throw error;
        } finally {
          setItemLoading(variantId, false);
        }
      });
    }, 300);

    debounceTimers.current.set(variantId, timer);
  }, [storeUpdateQuantity, isAuthenticated, syncToServer, setItemLoading, enqueueOperation]);

  /**
   * Remove item from cart with server sync and rollback
   */
  const removeItem = useCallback(async (variantId: string) => {
    // Clear any pending debounce for this item
    const existingTimer = debounceTimers.current.get(variantId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      debounceTimers.current.delete(variantId);
    }

    // Capture the item for rollback if server removal fails
    const previousItems = useCartStore.getState().items;
    const removedItem = previousItems.find(i => i.variantId === variantId);

    if (!removedItem) return;

    // Optimistic local update
    storeRemoveItem(variantId);

    // Sync to server if authenticated
    if (isAuthenticated) {
      setItemLoading(variantId, true);

      const operationId = `remove-${variantId}-${Date.now()}`;
      enqueueOperation(operationId, async () => {
        try {
          // Pass both cartLineItemId (if available) and variantId, just like old storefront
          await syncToServer("remove", {
            cartLineItemId: removedItem.cartLineItemId,
            variantId
          });
        } catch (error) {
          // If the item was already removed on the server ("not found"),
          // don't rollback — the desired state (item removed) is already achieved.
          if (isNotFoundError(error)) {
            return;
          }
          // Rollback: restore the item
          storeAddItem(removedItem);
          toast.error("Failed to remove item", {
            description: "The item couldn't be removed. Please try again.",
          });
          throw error;
        } finally {
          setItemLoading(variantId, false);
        }
      });
    }
  }, [storeRemoveItem, storeAddItem, isAuthenticated, syncToServer, setItemLoading, enqueueOperation]);

  /**
   * Clear entire cart with server sync and rollback (includes fulfillment preferences)
   */
  const clearCart = useCallback(async () => {
    // Clear all debounce timers
    debounceTimers.current.forEach(timer => clearTimeout(timer));
    debounceTimers.current.clear();

    // Capture previous state for rollback
    const previousItems = useCartStore.getState().items;

    // Optimistic local update
    storeClearCart();

    // Sync to server if authenticated
    if (isAuthenticated) {
      const operationId = `clear-${Date.now()}`;
      enqueueOperation(operationId, async () => {
        try {
          await syncToServer("clear");
        } catch (error) {
          // Rollback: restore all items
          syncFromServer(previousItems);
          toast.error("Failed to clear cart", {
            description: "Your cart couldn't be cleared. Please try again.",
          });
          throw error;
        }
      });
    }
  }, [storeClearCart, syncFromServer, isAuthenticated, syncToServer, enqueueOperation]);

  /**
   * Clear cart items only, preserving fulfillment preferences (used after checkout)
   */
  const clearCartItems = useCallback(async () => {
    // Clear all debounce timers
    debounceTimers.current.forEach(timer => clearTimeout(timer));
    debounceTimers.current.clear();

    // Capture previous state for rollback
    const previousItems = useCartStore.getState().items;

    // Optimistic local update - preserves fulfillment preferences
    storeClearCartItems();

    // Sync to server if authenticated
    if (isAuthenticated) {
      const operationId = `clear-${Date.now()}`;
      enqueueOperation(operationId, async () => {
        try {
          await syncToServer("clear");
        } catch (error) {
          // Rollback: restore all items
          syncFromServer(previousItems);
          toast.error("Failed to clear cart", {
            description: "Your cart couldn't be cleared. Please try again.",
          });
          throw error;
        }
      });
    }
  }, [storeClearCartItems, syncFromServer, isAuthenticated, syncToServer, enqueueOperation]);

  return {
    items,
    addItem,
    updateItemQuantity,
    removeItem,
    clearCart,
    clearCartItems,
    isItemLoading,
    loadingItems,
  };
}
