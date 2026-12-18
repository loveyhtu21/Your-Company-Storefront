"use client";

import { useEffect } from "react";
import { useAccountStore } from "~/lib/stores/account";
import type { User } from "~/lib/types";

interface AccountSyncProps {
  /** The original user who logged in - has companyContacts for account switcher */
  originalUser: User | null;
  /** The customer currently being acted as (company when acting as contact) */
  activeCustomer: User | null;
  /** Contact ID if acting as a company, null if personal account */
  activeContactId: string | null;
}

/**
 * Component that syncs account context from server to client store.
 * 
 * Handles the separation between:
 * - originalUser: The person who logged in (has companyContacts for switching)
 * - activeCustomer: The customer currently being acted as (may be a company)
 * - activeContactId: Which contact is selected (null = personal account)
 */
export function AccountSync({ originalUser, activeCustomer, activeContactId }: AccountSyncProps) {
  const setAccountContext = useAccountStore((state) => state.setAccountContext);

  useEffect(() => {
    // Update account store with full context
    setAccountContext(originalUser, activeCustomer, activeContactId);
  }, [originalUser, activeCustomer, activeContactId, setAccountContext]);

  return null;
}
