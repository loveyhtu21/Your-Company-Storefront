# Tenant Feature Flags

## Overview

Control feature availability per tenant account, allowing different storefronts to have different capabilities based on their subscription tier or business needs.

## Current State

- All features are available to all tenants
- No mechanism to enable/disable features per account
- Intercom is conditionally rendered based on `intercomAppId`

## Proposed Implementation

### 1. Define Feature Flags

```typescript
// app/lib/stores/features.ts
export interface TenantFeatures {
  // Checkout & Fulfillment
  enableShipping: boolean;
  enablePickup: boolean;
  enableDelivery: boolean;
  enableGuestCheckout: boolean;
  
  // Payments
  enableCreditCard: boolean;
  enableGooglePay: boolean;
  enableApplePay: boolean;
  enablePayByTerms: boolean;  // B2B credit
  enableSavedPaymentMethods: boolean;
  
  // Product Features
  enableProductSearch: boolean;
  enableProductFilters: boolean;
  enableInventoryDisplay: boolean;
  enableWishlist: boolean;
  
  // Customer Features
  enableOrderTracking: boolean;
  enableOrderHistory: boolean;
  enableReordering: boolean;
  
  // Support
  enableIntercom: boolean;
  enableContactForm: boolean;
  
  // Analytics
  enableGoogleAnalytics: boolean;
  enableFacebookPixel: boolean;
}

export const DEFAULT_FEATURES: TenantFeatures = {
  enableShipping: true,
  enablePickup: true,
  enableDelivery: false,
  enableGuestCheckout: false,
  enableCreditCard: true,
  enableGooglePay: false,
  enableApplePay: false,
  enablePayByTerms: false,
  enableSavedPaymentMethods: true,
  enableProductSearch: true,
  enableProductFilters: true,
  enableInventoryDisplay: true,
  enableWishlist: false,
  enableOrderTracking: true,
  enableOrderHistory: true,
  enableReordering: true,
  enableIntercom: true,
  enableContactForm: false,
  enableGoogleAnalytics: false,
  enableFacebookPixel: false,
};
```

### 2. Feature Store

```typescript
// app/lib/stores/features.ts
import { create } from "zustand";

interface FeatureStore {
  features: TenantFeatures;
  setFeatures: (features: Partial<TenantFeatures>) => void;
  isEnabled: (feature: keyof TenantFeatures) => boolean;
}

export const useFeatureStore = create<FeatureStore>((set, get) => ({
  features: DEFAULT_FEATURES,
  setFeatures: (features) => 
    set((state) => ({ features: { ...state.features, ...features } })),
  isEnabled: (feature) => get().features[feature],
}));
```

### 3. Feature Provider

```tsx
// app/components/providers/feature-provider.tsx
import { useEffect } from "react";
import { useFeatureStore, type TenantFeatures } from "~/lib/stores/features";

interface FeatureProviderProps {
  features: Partial<TenantFeatures>;
  children: React.ReactNode;
}

export function FeatureProvider({ features, children }: FeatureProviderProps) {
  const setFeatures = useFeatureStore((s) => s.setFeatures);
  
  useEffect(() => {
    setFeatures(features);
  }, [features, setFeatures]);
  
  return <>{children}</>;
}
```

### 4. Feature Hook

```typescript
// app/lib/hooks/useFeature.ts
import { useFeatureStore, type TenantFeatures } from "~/lib/stores/features";

export function useFeature(feature: keyof TenantFeatures): boolean {
  return useFeatureStore((s) => s.isEnabled(feature));
}

export function useFeatures(): TenantFeatures {
  return useFeatureStore((s) => s.features);
}
```

### 5. Conditional Feature Rendering

```tsx
// Usage in components
function CheckoutOptions() {
  const enableShipping = useFeature("enableShipping");
  const enablePickup = useFeature("enablePickup");
  
  return (
    <div>
      {enablePickup && <PickupOption />}
      {enableShipping && <ShippingOption />}
    </div>
  );
}

// Or with a wrapper component
function Feature({ name, children }: { name: keyof TenantFeatures; children: React.ReactNode }) {
  const enabled = useFeature(name);
  return enabled ? <>{children}</> : null;
}

// Usage
<Feature name="enableWishlist">
  <WishlistButton />
</Feature>
```

### 6. Where the Flags Come From

> **Since the move to the Storefront REST API, per-store settings are local.** One copy of this
> code serves one store, and settings such as the shipping offer live in `app/general.config.ts`
> (see `README.md` → General settings). Decide before starting whether these flags stay local config
> (recommended, no backend work) or become new `GET /storefront` fields, which would need a backend
> change and a mapping in `toAccount` (`app/lib/rest/adapters.ts`).

As local config:

```typescript
// app/general.config.ts
export const general = {
  shippingEnabled: true,
  // New
  pickupEnabled: true,
  guestCheckoutEnabled: false,
  // ... etc
};
```

### 7. Load Features in Root

```tsx
// app/root.tsx
export async function loader({ request }: Route.LoaderArgs) {
  // ... existing code
  
  // Parse features from account data
  const features = {
    enableShipping: account?.features?.enableShipping ?? true,
    enablePickup: account?.features?.enablePickup ?? true,
    // ... map all features
  };
  
  return { features, brandConfig, user /* ... */ };
}

export default function App() {
  const { features, /* ... */ } = useLoaderData<typeof loader>();
  
  return (
    <FeatureProvider features={features}>
      {/* ... */}
    </FeatureProvider>
  );
}
```

## Files to Create

- `app/lib/stores/features.ts` - Feature store and types
- `app/components/providers/feature-provider.tsx` - Provider component
- `app/lib/hooks/useFeature.ts` - Feature hooks

## Files to Modify

- `app/root.tsx` - Load and provide features
- `app/general.config.ts` - Add the new flags
- Various components - Use feature flags

## Benefits

- Flexible per-tenant configuration
- Easy A/B testing of features
- Tier-based feature gating
- Clean conditional rendering

## Complexity

**Medium** - Requires backend API for feature storage

## Status

**Proposed** - Can start with hardcoded defaults, add API later
