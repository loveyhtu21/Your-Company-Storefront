"use client";

import { useCartSync } from "~/lib/hooks/useCartSync";

/**
 * Invisible component that handles cart synchronization
 * Place this in the root layout to enable cart sync across the app
 */
export function CartSyncProvider() {
  useCartSync();
  return null;
}
