import type { BrandConfig } from "./config";

/**
 * Convert a hex color to RGB components.
 */
function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16),
      }
    : null;
}

/**
 * Calculate relative luminance for a color.
 */
function getLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * Determine if a color is light or dark.
 */
function isLightColor(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  return getLuminance(rgb.r, rgb.g, rgb.b) > 0.179;
}

/**
 * Generate CSS custom property overrides for brand colors.
 * 
 * Minimalist approach: Only override accent-related variables (primary, secondary,
 * accent, ring) while keeping backgrounds, borders, and cards neutral.
 * 
 * This ensures brand colors pop on interactive elements (buttons, links, prices)
 * while maintaining a clean, consistent dark theme.
 * 
 * Injected server-side in root.tsx to avoid FOUC.
 */
function buildBrandBlock(primary: string, secondary: string): string {
  const primaryForeground = isLightColor(primary)
    ? "oklch(0.15 0.02 0)"
    : "oklch(0.98 0 0)";
  const secondaryForeground = isLightColor(secondary)
    ? "oklch(0.15 0.02 0)"
    : "oklch(0.98 0 0)";

  // Note: --ring is intentionally NOT overridden so the focus ring stays
  // neutral (shadcn-style) instead of adopting the brand primary color.
  return `
      --primary: ${primary};
      --primary-foreground: ${primaryForeground};
      --secondary: ${secondary};
      --secondary-foreground: ${secondaryForeground};
      --accent: ${primary};
      --accent-foreground: ${primaryForeground};
  `.trim();
}

export function generateBrandCssVariables(config: BrandConfig): string {
  // When per-mode variants are provided (from `account.branding.colors`),
  // emit one block per mode so client-side theme toggling swaps colors correctly.
  if (config.themeVariants) {
    const { light, dark } = config.themeVariants;
    // :root follows the dark block to match app.css convention where
    // :root holds the dark theme defaults and .light overrides them.
    return `
    html.dark, :root {
      ${buildBrandBlock(dark.primary, dark.secondary)}
    }
    html.light {
      ${buildBrandBlock(light.primary, light.secondary)}
    }
    `.trim();
  }

  // Fallback: single color set (legacy behaviour — account API path).
  return `
    html.dark, html.light, :root {
      ${buildBrandBlock(config.primaryColor, config.secondaryColor)}
    }
  `.trim();
}
