# Typography Customization

## Overview

Allow tenants to customize fonts (display, body, mono) with dynamic font loading from Google Fonts or custom font URLs.

## Current State

- Fonts are hardcoded: Clash Display (display) + Archivo (body)
- Font files loaded via `@font-face` in `app/app.css`
- `BrandConfig` has `displayFont` and `bodyFont` fields but they're not customizable per tenant

## Proposed Implementation

### 1. Extend BrandConfig

```typescript
// app/lib/brand/config.ts
interface BrandConfig {
  // Font configuration
  displayFont: string;        // Headings (default: "Clash Display")
  displayFontUrl: string | null;  // Custom font URL or Google Fonts family
  bodyFont: string;           // Body text (default: "Archivo")  
  bodyFontUrl: string | null;
  monoFont: string;           // Code blocks (default: "JetBrains Mono")
  monoFontUrl: string | null;
  fontScale: number;          // Base size multiplier (0.9 - 1.2)
}
```

### 2. Dynamic Font Loading

Create a utility to generate font link tags:

```typescript
// app/lib/brand/fonts.server.ts
export function generateFontLinks(config: BrandConfig): string[] {
  const links: string[] = [];
  
  // Check if using Google Fonts or custom URLs
  if (config.displayFontUrl) {
    if (config.displayFontUrl.includes('fonts.googleapis.com')) {
      links.push(config.displayFontUrl);
    } else {
      // Generate @font-face for custom URL
    }
  }
  
  return links;
}

export function generateFontFaceCSS(config: BrandConfig): string {
  // Generate @font-face rules for custom fonts
}
```

### 3. Update root.tsx

```tsx
// app/root.tsx
export const links: Route.LinksFunction = () => {
  // Dynamic font links based on brand config
  const fontLinks = generateFontLinks(brandConfig);
  return [
    ...fontLinks.map(href => ({ rel: "stylesheet", href })),
    // ... other links
  ];
};
```

### 4. CSS Variable Updates

```typescript
// app/lib/brand/css-variables.ts
export function generateBrandCssVariables(config: BrandConfig): string {
  return `
    :root {
      --font-display: "${config.displayFont}", ui-sans-serif, system-ui;
      --font-body: "${config.bodyFont}", ui-sans-serif, system-ui;
      --font-mono: "${config.monoFont}", ui-monospace, monospace;
      --font-scale: ${config.fontScale};
    }
  `;
}
```

### 5. Font Scale Implementation

```css
/* app/app.css */
:root {
  font-size: calc(16px * var(--font-scale, 1));
}
```

## Curated Font Presets

Offer pre-configured font pairings:

| Preset | Display | Body | Style |
|--------|---------|------|-------|
| Modern | Clash Display | Archivo | Bold, geometric |
| Elegant | Fraunces | Satoshi | Sophisticated |
| Clean | Cabinet Grotesk | Inter | Minimal |
| Bold | Bebas Neue | Work Sans | Impactful |
| Friendly | Quicksand | Nunito | Approachable |

## Files to Modify

- `app/lib/brand/config.ts` - Add font config fields
- `app/lib/brand/fonts.server.ts` - New: Font loading utilities
- `app/lib/brand/css-variables.ts` - Generate font CSS vars
- `app/root.tsx` - Dynamic font link generation
- `app/app.css` - Use CSS variables for fonts

## Benefits

- Brand consistency with custom typography
- Performance optimized font loading
- Fallback fonts for reliability
- Font scale for accessibility

## Complexity

**Medium** - Requires careful font loading optimization

## Status

**Proposed** - Can be implemented frontend-only with font URL support
