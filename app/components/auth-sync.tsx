"use client";

import { useEffect, useRef } from "react";
import { useAuthStore, useCartStore, useAccountStore, type AuthUser } from "~/lib/stores";
import { clearCartLocalStorage } from "~/lib/stores/cart";

interface AuthSyncProps {
  user: AuthUser | null;
}

const AUTH_USER_ID_KEY = "skutally-auth-user-id";

/**
 * Get the previous user ID from localStorage.
 * This tracks the last known authenticated user across page reloads.
 */
function getPreviousUserId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(AUTH_USER_ID_KEY);
  } catch {
    return null;
  }
}

/**
 * Store the current user ID in localStorage for cross-reload tracking.
 * Pass null to clear (on logout).
 */
function setPreviousUserId(userId: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (userId) {
      localStorage.setItem(AUTH_USER_ID_KEY, userId);
    } else {
      localStorage.removeItem(AUTH_USER_ID_KEY);
    }
  } catch {
    // Ignore localStorage errors
  }
}

/**
 * Clear stale auth/account localStorage keys from old persist middleware.
 * These stores no longer use persist, but users may have stale data.
 */
function clearStaleLocalStorage() {
  if (typeof window === "undefined") return;
  
  try {
    // Clear old boolean tracking key if it exists
    const staleKeys = ["skutally-auth", "skutally-account", "skutally-auth-session"];
    staleKeys.forEach((key) => {
      if (localStorage.getItem(key)) {
        localStorage.removeItem(key);
      }
    });
  } catch (error) {
    console.error("[AuthSync] Error clearing stale localStorage:", error);
  }
}

/**
 * Component that syncs server session state with client auth store.
 * Place this in the root layout to keep auth state consistent.
 * 
 * The server session (HTTP-only cookie) is the single source of truth for auth.
 * This component syncs that state to the client-side Zustand stores.
 * 
 * Handles three scenarios:
 * 1. Logout: Server returns no user, clear auth store and cart
 * 2. Login: New session, sync to auth store
 * 3. Account switch (B2B): Different customer ID, sync and clear cart
 *    (Cart is tied to customer, so switching accounts means new cart)
 * 
 * IMPORTANT: Guest cart must be preserved during login flow!
 * Only clear cart on actual logout or account switch.
 * 
 * LOGOUT DETECTION: We track the previous userId in localStorage to detect
 * when a user was logged in before a page reload. If server now says no user
 * but we had a previous user, that's a logout.
 */
export function AuthSync({ user }: AuthSyncProps) {
  const { setUser, user: storeUser } = useAuthStore();
  const clearCart = useCartStore((state) => state.clearCart);
  const clearAccount = useAccountStore((state) => state.clearAccount);
  const hasHandledInitialSync = useRef(false);
  const prevUserId = useRef<string | null>(null);

  // Clear stale localStorage from old persist middleware on mount
  useEffect(() => {
    clearStaleLocalStorage();
  }, []);

  useEffect(() => {
    const currentUserId = user?.id || null;
    
    // Handle initial sync on mount
    if (!hasHandledInitialSync.current) {
      hasHandledInitialSync.current = true;
      prevUserId.current = currentUserId;
      
      // Get previous user ID from localStorage (persists across reloads)
      const previousUserId = getPreviousUserId();

      // Always sync server state to store on initial load
      setUser(user);
      
      // LOGOUT DETECTION: Server is the source of truth.
      // If server says no user but we previously had a user, that's a logout.
      if (!currentUserId && previousUserId) {
        clearCart();
        clearCartLocalStorage();
        clearAccount();
        setPreviousUserId(null);
      } else if (currentUserId) {
        // User is logged in (same user, different user, or new login)
        // Update the tracking to current user
        if (currentUserId !== previousUserId) {
          // If switching to a different user (account switch), clear cart
          // but don't call clearAccount - AccountSync will handle that
          if (previousUserId && currentUserId !== previousUserId) {
            clearCart();
            clearCartLocalStorage();
          }
        }
        setPreviousUserId(currentUserId);
      }
      
      return;
    }
    
    // Handle subsequent auth state changes (navigation, login, logout)
    const prevId = prevUserId.current;
    prevUserId.current = currentUserId;
    
    // Logout detected during navigation
    if (!currentUserId && prevId) {
      setUser(null);
      clearCart();
      clearCartLocalStorage();
      clearAccount();
      setPreviousUserId(null);
      return;
    }
    
    // Login detected during navigation
    if (currentUserId && !prevId) {
      setUser(user);
      setPreviousUserId(currentUserId);
      return;
    }
    
    // Account switch detected (B2B contact switch or different user)
    if (currentUserId && prevId && currentUserId !== prevId) {
      setUser(user);
      clearCart();
      clearCartLocalStorage();
      setPreviousUserId(currentUserId);
      return;
    }
    
    // Same user - keep store in sync with any updates (e.g., name changes)
    if (currentUserId && prevId && currentUserId === prevId) {
      setUser(user);
    }
  }, [user, storeUser, setUser, clearCart, clearAccount]);

  return null;
}
