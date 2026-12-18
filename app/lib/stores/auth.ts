import { create } from "zustand";

export interface AuthUser {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  businessName?: string;
  intercomId?: string;
}

interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;

  // Actions
  setUser: (user: AuthUser | null) => void;
  login: (user: AuthUser) => void;
  logout: () => void;
  setLoading: (loading: boolean) => void;
}

/**
 * Auth store - NOT persisted to localStorage.
 * 
 * Auth state comes from server session (HTTP-only cookie) and is synced
 * to this store via AuthSync component on every page load.
 * 
 * This ensures the server session is the single source of truth for auth,
 * preventing stale localStorage data from causing hydration mismatches.
 */
export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  isAuthenticated: false,
  isLoading: false,

  setUser: (user) =>
    set({
      user,
      isAuthenticated: !!user,
    }),

  login: (user) =>
    set({
      user,
      isAuthenticated: true,
      isLoading: false,
    }),

  logout: () =>
    set({
      user: null,
      isAuthenticated: false,
    }),

  setLoading: (loading) => set({ isLoading: loading }),
}));
