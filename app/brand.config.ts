// ============================================
// Brand Configuration
// ============================================
//
// The storefront's branding. The API serves none of it: a store's look lives
// here and in the /public/brand assets folder. Settings that are not about the
// look, such as whether the store ships, are in app/general.config.ts.
//
// To rebrand a copy of this template:
//   1. Set the values below: name, logo, favicon, colors and the top banner.
//   2. Drop your logo and favicon into public/brand/ (see public/brand/README.md).
//
// Everything a store changes about its look is in this one file, so a fork
// never edits shared code to rebrand, and a setup script can write it whole.
//
// One copy of this code serves ONE store, because these values are committed.
// A second store is a second repository or branch with its own values here.
//
// Asset paths are paths under public/ and are served from the site root,
// e.g. public/brand/logo.svg is referenced as "/brand/logo.svg".

export interface BrandDefinition {
  /** Store display name. Used in the browser tab title, SEO tags, the PWA
   * install label, and anywhere the header has no logo image to show. */
  name: string;

  /** Logo image path, shown in the header and used for manifest icons. This is
   * the light-mode logo when `logoDark` is also set. */
  logo: string;

  /** Dark-mode logo path. A logo is served as an <img>, which is an isolated
   * document and cannot read the page's theme class, so a logo with a baked-in
   * background needs one file per mode. Leave unset (or null) when a single
   * logo reads correctly on both a light and a dark header. */
  logoDark?: string | null;

  /** Favicon path, shown in the browser tab. */
  favicon: string;

  /** Brand colors, one pair per theme mode. `primary` colors buttons, links
   * and highlights; `secondary` colors muted accents. Any CSS color, usually a
   * hex code like "#1a5c57". Pick each pair so it reads well on that mode's
   * background: dark text colors on light, bright ones on dark. */
  colors: {
    light: BrandColorPair;
    dark: BrandColorPair;
  };

  /** One line of text shown in a bar above the header on every page, such as
   * a phone number or a shipping offer. Plain text: it is shown exactly as
   * written, so HTML tags appear as typed. null hides the bar. */
  topBanner: string | null;
}

export interface BrandColorPair {
  primary: string;
  secondary: string;
}

// These are shipped placeholders so a fresh copy visibly asks to be rebranded.
// Run `pnpm quickstart` to set your store name, logo and banner; edit the
// `colors` below by hand to change the palette.
export const brand: BrandDefinition = {
  name: "Your Company Name",
  logo: "/brand/logo.svg",
  logoDark: "/brand/logo-dark.svg",
  favicon: "/brand/favicon.svg",
  colors: {
    light: { primary: "#1a5c57", secondary: "#696969" }, // Deep teal / gray
    dark: { primary: "#f5c518", secondary: "#94A3B8" }, // Gold / slate
  },
  // Plain text shown in a bar above the header. Set to null to hide it.
  topBanner: "Welcome. Customize this message in app/brand.config.ts",
};
