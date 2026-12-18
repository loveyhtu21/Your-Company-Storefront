"use client";

import { useEffect, useState, createContext, useContext } from "react";
import { useCartStore } from "~/lib/stores/cart";
import type { Cart, CartItem } from "~/lib/types";

interface CartContextValue {
  items: CartItem[];
  totalItems: number;
  subtotal: number;
  isEmpty: boolean;
  isLoading: boolean;
  error: string | null;
  addItem: (item: CartItem) => void;
  updateItemQuantity: (id: string, quantity: number) => void;
  removeItem: (id: string) => void;
  clearCart: () => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  syncFromServer: (items: CartItem[]) => void;
}

const CartContext = createContext<CartContextValue | null>(null);

interface CartProviderProps {
  children: React.ReactNode;
}

/**
 * Cart Provider component that handles Zustand hydration for SSR
 */
export function CartProvider({ children }: CartProviderProps) {
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    setIsHydrated(true);
  }, []);

  // During SSR, provide default context
  if (!isHydrated) {
    const defaultValue: CartContextValue = {
      items: [],
      totalItems: 0,
      subtotal: 0,
      isEmpty: true,
      isLoading: false,
      error: null,
      addItem: () => {},
      updateItemQuantity: () => {},
      removeItem: () => {},
      clearCart: () => {},
      setLoading: () => {},
      setError: () => {},
      syncFromServer: () => {},
    };

    return (
      <CartContext.Provider value={defaultValue}>
        {children}
      </CartContext.Provider>
    );
  }

  // After hydration, render the actual provider
  return <CartProviderHydrated>{children}</CartProviderHydrated>;
}

function CartProviderHydrated({ children }: CartProviderProps) {
  const store = useCartStore();

  const value: CartContextValue = {
    items: store.items,
    totalItems: store.totalItems,
    subtotal: store.subtotal,
    isEmpty: store.isEmpty,
    isLoading: store.isLoading,
    error: store.error,
    addItem: store.addItem,
    updateItemQuantity: store.updateItemQuantity,
    removeItem: store.removeItem,
    clearCart: store.clearCart,
    setLoading: store.setLoading,
    setError: store.setError,
    syncFromServer: store.syncFromServer,
  };

  return (
    <CartContext.Provider value={value}>
      {children}
    </CartContext.Provider>
  );
}

/**
 * Hook to use cart context
 */
export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  
  if (!context) {
    // Fallback for SSR or when not wrapped in provider
    return {
      items: [],
      totalItems: 0,
      subtotal: 0,
      isEmpty: true,
      isLoading: false,
      error: null,
      addItem: () => {},
      updateItemQuantity: () => {},
      removeItem: () => {},
      clearCart: () => {},
      setLoading: () => {},
      setError: () => {},
      syncFromServer: () => {},
    };
  }
  
  return context;
}
