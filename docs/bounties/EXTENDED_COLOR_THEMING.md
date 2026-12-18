# Extended Color Theming

## Overview

Expand the white-label color system beyond primary/secondary to support full palette customization per tenant, including background, card, accent, and semantic colors.

## Current State

- `app/lib/brand/config.ts` defines `AccountBranding` with `primaryColor` and `secondaryColor`
- `app/lib/brand/css-variables.ts` generates CSS custom properties
- Colors are injected server-side in `app/root.tsx`

## Proposed Implementation

### 1. Extend AccountBranding Type

```typescript
// app/lib/brand/config.ts
interface AccountBranding {
  // Existing
  primaryColor: string | null;
  secondaryColor: string | null;
  
  // New color fields
  backgroundColor: string | null;      // Page background
  foregroundColor: string | null;      // Primary text
  cardColor: string | null;            // Card/surface background
  accentColor: string | null;          // CTA highlights (defaults to primary)
  mutedColor: string | null;           // Disabled/subtle elements
  borderColor: string | null;          // Border overrides
  destructiveColor: string | null;     // Error/delete states
}
```

### 2. Add Contrast Calculation

Implement automatic foreground color calculation based on background luminance:

```typescript
// app/lib/brand/color-utils.ts
export function getContrastColor(backgroundColor: string): string {
  // Parse OKLCH color and calculate luminance
  // Return light or dark foreground based on contrast ratio
}

export function generateColorPalette(primary: string): ColorPalette {
  // Generate complementary colors from primary
  // Include lighter/darker variants
}
```

### 3. Update CSS Variable Generation

```typescript
// app/lib/brand/css-variables.ts
export function generateBrandCssVariables(config: BrandConfig): string {
  return `
    :root {
      --background: ${config.backgroundColor};
      --foreground: ${config.foregroundColor};
      --card: ${config.cardColor};
      --primary: ${config.primaryColor};
      --secondary: ${config.secondaryColor};
      --accent: ${config.accentColor};
      --muted: ${config.mutedColor};
      --border: ${config.borderColor};
      --destructive: ${config.destructiveColor};
      /* Auto-generated foreground colors */
      --primary-foreground: ${getContrastColor(config.primaryColor)};
      --card-foreground: ${getContrastColor(config.cardColor)};
    }
  `;
}
```

### 4. Where the Colours Come From

> **Since the move to the Storefront REST API, the API serves no branding.** `GET /storefront` carries
> only payment wiring and locations; a storefront's look lives in `app/brand.config.ts` and
> `THEME_DEFAULTS` in `app/lib/brand/config.ts` (see `AGENTS.md` → Branding). Decide before starting
> whether these values stay local config (recommended, no backend work) or become new `GET /storefront`
> fields, which would need a backend change and a mapping in `toAccount` (`app/lib/rest/adapters.ts`).

As local config, add the new colours to each mode's pair in `colors` in `app/brand.config.ts`
(extend `BrandColorPair` there), which `THEME_COLORS` in `app/lib/brand/config.ts` reads:

```typescript
// Existing: primary, secondary (brand.colors.dark / .light). New:
background, card, accent, muted, border
```

## Files to Modify

- `app/lib/brand/config.ts` - Extend types and defaults
- `app/lib/brand/css-variables.ts` - Generate more CSS vars
- `app/brand.config.ts` - Add the new colours to `BrandColorPair` and to each mode in `colors`
- `app/app.css` - Ensure all vars are used consistently

## Benefits

- Full visual customization per tenant
- Consistent branding across all UI elements
- Automatic contrast handling for accessibility
- Reduced CSS overrides needed per tenant

## Complexity

**Medium** - Requires backend API updates for new fields

## Status

**Proposed** - Requires backend support for additional branding fields
