import { create } from "zustand";
import type { User, LocationSelection } from "~/lib/types";

/**
 * Account store for user session and location state.
 * 
 * NOT persisted to localStorage - account state comes from server session
 * and is synced via AccountSync component on every page load.
 * 
 * Tracks both the original authenticated user and the active customer context
 * to support B2B account switching.
 * 
 * - originalUser: The user who logged in (has companyContacts for switching)
 * - activeCustomer: The customer currently being acted as (may be a company)
 * - activeContactId: The contact ID if acting as a company, null for personal
 */
interface AccountState {
  // Original authenticated user (has companyContacts for account switcher)
  originalUser: User | null;
  
  // Active customer being acted as (company when using contact, same as original when personal)
  activeCustomer: User | null;
  
  // Contact ID if acting as a company account, null if personal
  activeContactId: string | null;

  // Selected location (pickup or shipping address)
  location: LocationSelection | null;

  // Actions
  setOriginalUser: (user: User | null) => void;
  setActiveCustomer: (customer: User | null) => void;
  setActiveContactId: (contactId: string | null) => void;
  setAccountContext: (original: User | null, active: User | null, contactId: string | null) => void;
  setLocation: (location: LocationSelection) => void;
  clearAccount: () => void;
  logout: () => void;
}

export const useAccountStore = create<AccountState>()((set) => ({
  // Initial state
  originalUser: null,
  activeCustomer: null,
  activeContactId: null,
  location: null,

  // Set original authenticated user
  setOriginalUser: (user: User | null) => {
    set({ originalUser: user });
  },

  // Set active customer context
  setActiveCustomer: (customer: User | null) => {
    set({ activeCustomer: customer });
  },

  // Set active contact ID
  setActiveContactId: (contactId: string | null) => {
    set({ activeContactId: contactId });
  },

  // Set full account context at once (used by AccountSync)
  setAccountContext: (original: User | null, active: User | null, contactId: string | null) => {
    set({
      originalUser: original,
      activeCustomer: active,
      activeContactId: contactId,
    });
  },

  // Set selected location
  setLocation: (location: LocationSelection) => {
    set({ location });
  },

  // Clear account data (keeps location)
  clearAccount: () => {
    set({
      originalUser: null,
      activeCustomer: null,
      activeContactId: null,
    });
  },

  // Full logout - clear everything
  logout: () => {
    set({
      originalUser: null,
      activeCustomer: null,
      activeContactId: null,
      location: null,
    });
  },
}));

// Legacy alias for backwards compatibility
// Components using useAccountStore().user should migrate to originalUser or activeCustomer
export const useAccountStoreCompat = () => {
  const store = useAccountStore();
  return {
    ...store,
    // Provide legacy 'user' field pointing to originalUser for backwards compat
    user: store.originalUser,
    setUser: store.setOriginalUser,
    selectedContactId: store.activeContactId,
    selectedContactName: store.activeCustomer?.businessName || null,
    setSelectedContact: (id: string, name: string) => {
      store.setActiveContactId(id);
    },
    clearUser: store.clearAccount,
  };
};
