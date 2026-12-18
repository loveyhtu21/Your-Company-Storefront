import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Cart, CartItem, FulfillmentType } from "~/lib/types";

interface CartState extends Cart {
  isLoading: boolean;
  error: string | null;
  _hasHydrated: boolean;

  // Fulfillment state
  fulfillmentType: FulfillmentType;
  selectedLocationId: string | null;
  selectedShippingAddressId: string | null;

  // Actions - use variantId as the unique key
  addItem: (item: CartItem) => void;
  updateItemQuantity: (variantId: string, quantity: number) => void;
  removeItem: (variantId: string) => void;
  clearCart: () => void;
  clearCartItems: () => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  syncFromServer: (items: CartItem[]) => void;
  setCartLineItemId: (variantId: string, cartLineItemId: string) => void;
  setHasHydrated: (value: boolean) => void;
  
  // Fulfillment actions
  setFulfillmentType: (type: FulfillmentType) => void;
  setSelectedLocationId: (locationId: string | null) => void;
  setSelectedShippingAddressId: (addressId: string | null) => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      // Initial state
      items: [],
      totalItems: 0,
      subtotal: 0,
      isEmpty: true,
      isLoading: true,
      error: null,
      _hasHydrated: false,

      // Fulfillment initial state
      fulfillmentType: "pick_up",
      selectedLocationId: null,
      selectedShippingAddressId: null,

      // Set hydration status
      setHasHydrated: (value: boolean) => {
        set({ _hasHydrated: value });
      },

      // Add item to cart (optimistic)
      addItem: (item: CartItem) => {
        const { items } = get();
        const existingItem = items.find((i) => i.variantId === item.variantId);

        if (existingItem) {
          // Update quantity if item exists
          const updatedItems = items.map((i) =>
            i.variantId === item.variantId
              ? { ...i, quantity: i.quantity + item.quantity }
              : i
          );
          set({
            items: updatedItems,
            ...calculateTotals(updatedItems),
          });
        } else {
          // Add new item
          const updatedItems = [...items, item];
          set({
            items: updatedItems,
            ...calculateTotals(updatedItems),
          });
        }
      },

      // Update item quantity - use variantId as key
      updateItemQuantity: (variantId: string, quantity: number) => {
        const { items } = get();

        if (quantity <= 0) {
          // Remove item if quantity is 0 or less
          const updatedItems = items.filter((i) => i.variantId !== variantId);
          set({
            items: updatedItems,
            ...calculateTotals(updatedItems),
          });
        } else {
          // Update quantity
          const updatedItems = items.map((i) =>
            i.variantId === variantId ? { ...i, quantity } : i
          );
          set({
            items: updatedItems,
            ...calculateTotals(updatedItems),
          });
        }
      },

      // Remove item from cart - use variantId as key
      removeItem: (variantId: string) => {
        const { items } = get();
        const updatedItems = items.filter((i) => i.variantId !== variantId);
        set({
          items: updatedItems,
          ...calculateTotals(updatedItems),
        });
      },

      // Clear entire cart and reset fulfillment preferences
      clearCart: () => {
        set({
          items: [],
          totalItems: 0,
          subtotal: 0,
          isEmpty: true,
          fulfillmentType: "pick_up",
          selectedLocationId: null,
          selectedShippingAddressId: null,
        });
      },

      // Clear only cart items, preserve fulfillment preferences (used after checkout)
      clearCartItems: () => {
        set({
          items: [],
          totalItems: 0,
          subtotal: 0,
          isEmpty: true,
        });
      },

      // Set loading state
      setLoading: (loading: boolean) => {
        set({ isLoading: loading });
      },

      // Set error state
      setError: (error: string | null) => {
        set({ error });
      },

      // Sync cart from server response
      syncFromServer: (items: CartItem[]) => {
        set({
          items,
          ...calculateTotals(items),
          isLoading: false,
        });
      },

      // Update cartLineItemId for a specific item (used after server add)
      // This avoids resetting global isLoading state when multiple items are in flight
      setCartLineItemId: (variantId: string, cartLineItemId: string) => {
        const { items } = get();
        const updatedItems = items.map(i =>
          i.variantId === variantId ? { ...i, cartLineItemId } : i
        );
        set({
          items: updatedItems,
          ...calculateTotals(updatedItems),
        });
      },

      // Fulfillment actions
      setFulfillmentType: (type: FulfillmentType) => {
        set({ fulfillmentType: type });
      },

      setSelectedLocationId: (locationId: string | null) => {
        set({ selectedLocationId: locationId });
      },

      setSelectedShippingAddressId: (addressId: string | null) => {
        set({ selectedShippingAddressId: addressId });
      },
    }),
    {
      name: "skutally-cart",
      partialize: (state) => ({
        items: state.items,
        totalItems: state.totalItems,
        subtotal: state.subtotal,
        isEmpty: state.isEmpty,
        fulfillmentType: state.fulfillmentType,
        selectedLocationId: state.selectedLocationId,
        selectedShippingAddressId: state.selectedShippingAddressId,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

// Helper function to calculate totals
function calculateTotals(items: CartItem[]) {
  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  return {
    totalItems,
    subtotal,
    isEmpty: items.length === 0,
  };
}

/**
 * Wait for the cart store to be hydrated from localStorage
 * Returns immediately if already hydrated
 */
export function waitForCartHydration(): Promise<void> {
  return new Promise((resolve) => {
    // Check if already hydrated
    if (useCartStore.getState()._hasHydrated) {
      resolve();
      return;
    }

    // Subscribe to changes and wait for hydration
    const unsubscribe = useCartStore.subscribe((state) => {
      if (state._hasHydrated) {
        unsubscribe();
        resolve();
      }
    });
  });
}

/**
 * Get cart items from localStorage directly
 * This bypasses the Zustand store hydration race condition
 */
export function getCartItemsFromLocalStorage(): CartItem[] {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const stored = localStorage.getItem("skutally-cart");
    if (!stored) {
      return [];
    }

    const parsed = JSON.parse(stored);
    if (parsed?.state?.items && Array.isArray(parsed.state.items)) {
      return parsed.state.items;
    }
  } catch (error) {
    console.error("Error reading cart from localStorage:", error);
  }

  return [];
}

/**
 * Clear cart from localStorage directly
 * Used on logout/account switch to ensure cart is fully reset
 */
export function clearCartLocalStorage(): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    localStorage.removeItem("skutally-cart");
  } catch (error) {
    console.error("Error clearing cart from localStorage:", error);
  }
}
