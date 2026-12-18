import { brand, type BrandColorPair } from "~/brand.config";

export type { BrandColorPair };

// ============================================
// Brand Configuration Types
// ============================================

/**
 * Complete brand configuration with defaults applied.
 * This is what components consume via useBrand().
 *
 * Built from the local `app/brand.config.ts` (name, logo, favicon, colors)
 * plus the design-system constants below. The API serves no branding: a
 * storefront's look lives in this repository, and a fork rebrands by editing
 * `app/brand.config.ts` only.
 */
export interface BrandConfig {
  // Store-specific (from brand.config.ts)
  name: string;
  logoUrl: string | null;
  logoThumbUrl: string | null;
  primaryColor: string;
  secondaryColor: string;

  // Theme constants (not configurable per store)
  accentColor: string;        // = primaryColor
  displayFont: string;        // = "Geist"
  bodyFont: string;           // = "Geist"
  defaultTheme: "dark" | "light";
  borderRadius: string;       // = "0.75rem"

  /**
   * Per-mode color variants. When set, CSS variables are emitted for both
   * html.light and html.dark so that client-side theme toggling swaps the
   * correct brand colors. Unset: one color set serves both modes.
   */
  themeVariants?: {
    light: BrandColorPair;
    dark: BrandColorPair;
  };

  /** Per-mode logo overrides. */
  darkLogoUrl?: string | null;
  mobileLogoUrl?: string | null;

  /** Favicon paths per mode. */
  faviconUrl?: string | null;
  faviconDarkUrl?: string | null;

  /** Whether the storefront supports dark mode. */
  supportsDarkMode?: boolean;
  /** Whether the storefront follows the user's system theme. */
  autoSwitchWithSystem?: boolean;
}

// ============================================
// Theme Defaults
// ============================================

/**
 * Brand colors per theme mode, from `app/brand.config.ts`. html.light and
 * html.dark each get their own pair.
 */
export const THEME_COLORS: { light: BrandColorPair; dark: BrandColorPair } = brand.colors;

/**
 * Theme values that are part of the storefront's design system rather than
 * per-store branding. These values match the base theme in app.css.
 */
export const THEME_DEFAULTS = {
  primaryColor: THEME_COLORS.dark.primary,     // Matches defaultTheme below
  secondaryColor: THEME_COLORS.dark.secondary,
  displayFont: "Geist",
  bodyFont: "Geist",
  defaultTheme: "dark" as "dark" | "light",
  borderRadius: "0.75rem",
  defaultStoreName: "Your Company Name",
} as const;

// ============================================
// Brand Config Factory
// ============================================

/**
 * Build the BrandConfig consumed across the app from the local
 * `app/brand.config.ts` and THEME_DEFAULTS. Pure: same output on every call.
 *
 * The one configured logo serves every logo slot and the one configured
 * favicon serves both favicon modes.
 */
export function createBrandConfig(): BrandConfig {
  const logoUrl = getBrandLogoUrl();
  const faviconUrl = getBrandFaviconUrl();

  return {
    name: getBrandStoreName(),
    logoUrl,
    logoThumbUrl: null,
    primaryColor: THEME_DEFAULTS.primaryColor,
    secondaryColor: THEME_DEFAULTS.secondaryColor,

    accentColor: THEME_DEFAULTS.primaryColor, // Accent = Primary
    displayFont: THEME_DEFAULTS.displayFont,
    bodyFont: THEME_DEFAULTS.bodyFont,
    defaultTheme: THEME_DEFAULTS.defaultTheme,
    borderRadius: THEME_DEFAULTS.borderRadius,
    themeVariants: THEME_COLORS,

    // Fall back to the light logo when no dark variant is configured, rather
    // than leaving it null: callers render darkLogoUrl in dark mode, and a
    // single logo that reads on both headers is a legitimate setup.
    darkLogoUrl: getBrandDarkLogoUrl() ?? logoUrl,
    mobileLogoUrl: logoUrl,
    faviconUrl,
    faviconDarkUrl: null,
    supportsDarkMode: true,
    autoSwitchWithSystem: false,
  };
}

// ============================================
// Brand Field Accessors
// ============================================
// For routes that need a single brand field (SEO meta tags, the PWA
// manifest) without building a full BrandConfig.

/** Store display name — page titles, SEO brand schema, the auth screens.
 * The API's store name is not read anywhere: this is the one source. */
export function getBrandStoreName(): string {
  return brand.name || THEME_DEFAULTS.defaultStoreName;
}

/** Logo path — the header, SEO meta tags, manifest icons. */
export function getBrandLogoUrl(): string | null {
  return brand.logo || null;
}

/** Dark-mode logo path, when the store ships a separate one. */
export function getBrandDarkLogoUrl(): string | null {
  return brand.logoDark || null;
}

/** Favicon path — the browser tab icon, and the apple-touch icon. */
export function getBrandFaviconUrl(): string | null {
  return brand.favicon || null;
}

/** Primary brand color — used by theme-color meta, manifest theme, etc. */
export function getBrandPrimaryColor(): string {
  return THEME_DEFAULTS.primaryColor;
}
