"use client";

import { useAuthStore, type AuthUser } from "~/lib/stores";

/**
 * Auth context value interface.
 * Provides access to auth state and actions.
 */
interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (user: AuthUser) => void;
  logout: () => void;
  setUser: (user: AuthUser | null) => void;
  setLoading: (loading: boolean) => void;
}

/**
 * Hook to access auth state from the Zustand store.
 * 
 * Auth state is managed by AuthSync component which syncs server session
 * to the useAuthStore. This hook provides a convenient interface to access
 * that state without needing to understand the internals.
 * 
 * Note: AuthProvider is no longer needed as a wrapper component.
 * Auth state comes from the server session and is synced by AuthSync.
 */
export function useAuth(): AuthContextValue {
  const store = useAuthStore();
  
  return {
    user: store.user,
    isAuthenticated: store.isAuthenticated,
    isLoading: store.isLoading,
    login: store.login,
    logout: store.logout,
    setUser: store.setUser,
    setLoading: store.setLoading,
  };
}

/**
 * @deprecated AuthProvider is no longer needed.
 * Auth state is managed by AuthSync component in root.tsx.
 * Use useAuth() hook directly to access auth state.
 * 
 * This component is kept for backwards compatibility but just renders children.
 */
interface AuthProviderProps {
  children: React.ReactNode;
  initialUser?: AuthUser | null;
}

export function AuthProvider({ children }: AuthProviderProps) {
  // No-op wrapper - auth is synced by AuthSync component
  return <>{children}</>;
}
