# Logo Variants

## Overview

Support multiple logo versions for different contexts: full logo, compact/icon, wordmark, and social sharing images.

## Current State

- `AccountBranding` has `logoUrl` and `logoThumbUrl`
- Header uses `logoUrl` with fallback to text store name
- Favicon uses `faviconUrl`

## Proposed Implementation

### 1. Extend Logo Configuration

```typescript
// app/lib/brand/config.ts
interface BrandLogos {
  /** Full logo for header (recommended: 200x50px) */
  full: string | null;
  
  /** Compact/square logo for mobile header, app icons (recommended: 48x48px) */
  compact: string | null;
  
  /** Text-only wordmark version */
  wordmark: string | null;
  
  /** Favicon (recommended: 32x32px, .ico or .png) */
  favicon: string | null;
  
  /** Open Graph image for social sharing (recommended: 1200x630px) */
  ogImage: string | null;
  
  /** Email header logo (recommended: 200x50px, works on white bg) */
  emailHeader: string | null;
  
  /** Apple Touch Icon (recommended: 180x180px) */
  appleTouchIcon: string | null;
}

interface BrandConfig {
  logos: BrandLogos;
  // ... other fields
}
```

### 2. Where the Logo Variants Come From

> **Since the move to the Storefront REST API, the API serves no branding.** `GET /storefront` carries
> only payment wiring and locations; a storefront's look lives in `app/brand.config.ts` and
> `THEME_DEFAULTS` in `app/lib/brand/config.ts` (see `AGENTS.md` → Branding). Decide before starting
> whether these values stay local config (recommended, no backend work) or become new `GET /storefront`
> fields, which would need a backend change and a mapping in `toAccount` (`app/lib/rest/adapters.ts`).

As local config, add the variants next to `logo` and `favicon` in `app/brand.config.ts`, with the
files in `public/brand/`:

```typescript
export const brand = {
  name: "…",
  logo: "/brand/logo.svg",          // full
  favicon: "/brand/favicon.svg",    // favicon
  // New
  logoCompact: "/brand/logo-compact.svg",
  ogImage: "/brand/og-image.png",
  emailHeader: "/brand/email-header.png",
  appleTouchIcon: "/brand/apple-touch-icon.png",
};
```

### 3. Responsive Logo Component

```tsx
// app/components/ui/brand-logo.tsx
interface BrandLogoProps {
  variant?: "full" | "compact" | "wordmark";
  className?: string;
}

export function BrandLogo({ variant = "full", className }: BrandLogoProps) {
  const brand = useBrand();
  
  const logoUrl = variant === "compact" 
    ? (brand.logos.compact || brand.logos.full)
    : brand.logos.full;
  
  if (!logoUrl) {
    return <span className="font-display font-bold">{brand.name}</span>;
  }
  
  return (
    <img 
      src={logoUrl} 
      alt={brand.name}
      className={cn("h-8 w-auto object-contain", className)}
    />
  );
}
```

### 4. Update Header Component

```tsx
// app/components/layout/header.tsx
<Link to="/" className="flex items-center gap-2">
  {/* Full logo on desktop */}
  <BrandLogo variant="full" className="hidden md:block" />
  {/* Compact logo on mobile */}
  <BrandLogo variant="compact" className="md:hidden" />
</Link>
```

### 5. Meta Tags for Social Sharing

```tsx
// app/root.tsx
export const meta: MetaFunction = ({ data }) => {
  const { brandConfig } = data;
  return [
    { property: "og:image", content: brandConfig.logos.ogImage },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { name: "twitter:image", content: brandConfig.logos.ogImage },
  ];
};
```

## Files to Modify

- `app/lib/brand/config.ts` - Add `BrandLogos` type
- `app/brand.config.ts` - Add the new logo variants
- `app/components/ui/brand-logo.tsx` - New: Logo component
- `app/components/layout/header.tsx` - Use responsive logos
- `app/root.tsx` - OG image meta tags

## Benefits

- Optimized logos for each context
- Better social sharing appearance
- Professional mobile experience
- Email branding consistency

## Complexity

**Low** - Mostly frontend changes, optional backend fields

## Status

**Proposed** - Can start with frontend component, add fields incrementally
