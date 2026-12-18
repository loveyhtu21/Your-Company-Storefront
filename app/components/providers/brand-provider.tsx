import { createContext, useContext, type ReactNode } from "react";
import type { BrandConfig } from "~/lib/brand/config";

// ============================================
// Brand Context
// ============================================

const BrandContext = createContext<BrandConfig | null>(null);

// ============================================
// BrandProvider Component
// ============================================

interface BrandProviderProps {
  config: BrandConfig;
  children: ReactNode;
}

/**
 * Provides brand configuration to all child components.
 * Wrap your app with this provider to enable useBrand() hook.
 */
export function BrandProvider({ config, children }: BrandProviderProps) {
  return (
    <BrandContext.Provider value={config}>{children}</BrandContext.Provider>
  );
}

// ============================================
// Hooks
// ============================================

/**
 * Access brand configuration from any component.
 * Throws an error if used outside BrandProvider.
 * 
 * @example
 * ```tsx
 * function Header() {
 *   const brand = useBrand();
 *   return <img src={brand.logoUrl} alt={brand.name} />;
 * }
 * ```
 */
export function useBrand(): BrandConfig {
  const context = useContext(BrandContext);
  if (!context) {
    throw new Error("useBrand must be used within a BrandProvider");
  }
  return context;
}

/**
 * Safe version that returns null if used outside BrandProvider.
 * Useful for components that may render before the provider is mounted.
 */
export function useBrandOptional(): BrandConfig | null {
  return useContext(BrandContext);
}
