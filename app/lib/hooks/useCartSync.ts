"use client";

import { useEffect, useRef, useCallback } from "react";
import { useCartStore, getCartItemsFromLocalStorage } from "~/lib/stores/cart";
import { useAuthStore } from "~/lib/stores/auth";
import { apiFetch } from "~/lib/api-client";
import { type JsonBody } from "~/lib/json";

/**
 * Hook to sync cart with server when user authenticates
 *
 * This hook:
 * 1. Detects when user becomes authenticated (via AuthSync from server)
 * 2. Reads local cart items DIRECTLY from localStorage (bypasses hydration race)
 * 3. Sends local cart items to server for MERGING (not replacement)
 * 4. Server merges local + server carts (server priority for existing items)
 * 5. Updates local state with merged cart
 *
 * IMPORTANT: Uses a sync lock with timestamp to prevent race conditions
 * that can cause cart duplication during rapid auth state changes.
 *
 * IMPORTANT: Logout/cart-clearing is handled EXCLUSIVELY by AuthSync, which
 * uses a localStorage-persisted user ID for reliable logout detection.
 * This hook must NOT attempt logout detection, because useAuthStore is not
 * persisted and can briefly show isAuthenticated=false during page loads
 * before AuthSync runs, causing false logout detection and cart clearing.
 */
export function useCartSync() {
  const { syncFromServer, setLoading, setError } = useCartStore();
  const { isAuthenticated, user } = useAuthStore();
  const userId = user?.id || null;
  const prevAuthState = useRef<boolean | null>(null); // null indicates first render
  const prevUserId = useRef<string | null>(null);
  const syncLock = useRef<{ inProgress: boolean; timestamp: number }>({
    inProgress: false,
    timestamp: 0
  });

  /**
   * Sync local cart with server cart
   * 
   * Two modes:
   * 1. isInitialLoad = true: User was already logged in, fetch server cart only
   *    (server is source of truth, don't send localStorage items)
   * 2. isInitialLoad = false: User just logged in, merge localStorage items to server
   *    (localStorage may have items from anonymous session)
   */
  const syncCartWithServer = useCallback(async (isInitialLoad: boolean = false) => {
    // Prevent concurrent syncs with a timestamp-based lock
    const now = Date.now();
    if (syncLock.current.inProgress) {
      return;
    }
    
    // Note: We intentionally do NOT debounce here based on timestamp.
    // The syncLock prevents concurrent syncs, and each sync reason
    // (initial load vs login) is handled distinctly in the effect below.
    // Adding a time-based debounce could skip legitimate login syncs.
    
    syncLock.current = { inProgress: true, timestamp: now };
    setLoading(true);
    setError(null);

    try {
      // CRITICAL: When user was already logged in (isInitialLoad = true),
      // the server cart is the source of truth. Do NOT send localStorage items.
      // This prevents stale localStorage data from overwriting the server cart.
      if (isInitialLoad) {
        const response = await apiFetch("/api/cart/sync", {
          credentials: "include",
        });

        if (!response.ok) {
          throw new Error("Failed to fetch cart from server");
        }

        const data = await response.json<JsonBody>();

        if (data.items) {
          // Replace localStorage with server data (server is source of truth)
          syncFromServer(data.items);
        }
        return;
      }

      // User just logged in - merge localStorage items to server
      // CRITICAL: Read cart items directly from localStorage
      // This bypasses the Zustand hydration race condition
      const itemsToSync = getCartItemsFromLocalStorage();

      // If no items to sync, just GET the server cart
      const shouldMerge = itemsToSync.length > 0;

      const response = await apiFetch("/api/cart/sync", {
        method: shouldMerge ? "POST" : "GET",
        headers: shouldMerge ? { "Content-Type": "application/json" } : undefined,
        credentials: "include",
        body: shouldMerge ? JSON.stringify({ items: itemsToSync }) : undefined,
      });

      if (!response.ok) {
        throw new Error("Failed to sync cart");
      }

      const data = await response.json<JsonBody>();

      if (data.items) {
        syncFromServer(data.items);
      }
    } catch (error) {
      console.error("[CartSync] Error:", error);
      setError("Failed to sync cart with server");
    } finally {
      setLoading(false);
      syncLock.current.inProgress = false;
    }
  }, [syncFromServer, setLoading, setError]);

  useEffect(() => {
    // First render: set initial state
    if (prevAuthState.current === null) {
      prevAuthState.current = isAuthenticated;
      prevUserId.current = userId;

      // If already authenticated on first render, sync cart (initial load)
      if (isAuthenticated) {
        syncCartWithServer(true);
      } else {
        // Not authenticated - no sync needed, clear the initial loading state
        setLoading(false);
      }
      return;
    }

    // Detect login (was not authenticated, now is)
    const justLoggedIn = !prevAuthState.current && isAuthenticated;

    // Detect account switch (still authenticated but user ID changed)
    const accountSwitched = isAuthenticated && prevUserId.current !== null
      && userId !== null && userId !== prevUserId.current;

    // Update prev state for next comparison
    prevAuthState.current = isAuthenticated;
    prevUserId.current = userId;

    // NOTE: Logout detection is handled exclusively by AuthSync component,
    // which uses localStorage-persisted user ID for reliable cross-reload
    // detection. We do NOT detect logout here because useAuthStore is not
    // persisted and can briefly show isAuthenticated=false during page loads
    // before AuthSync updates it, causing false logout detection.

    // On logout, just reset sync state (AuthSync handles cart clearing)
    if (!isAuthenticated && !justLoggedIn) {
      syncLock.current = { inProgress: false, timestamp: 0 };
    }

    // On login, sync cart with server (merge local + server)
    if (justLoggedIn) {
      syncCartWithServer(false);
    }

    // On account switch, fetch the new account's cart (server is source of truth)
    // AuthSync already cleared the old cart, we just need to fetch the new one
    if (accountSwitched) {
      syncCartWithServer(true);
    }
  }, [isAuthenticated, userId, syncCartWithServer, setLoading]);
}
