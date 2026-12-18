// Brand configuration and utilities
export {
  type BrandConfig,
  THEME_DEFAULTS,
  createBrandConfig,
  getBrandStoreName,
  getBrandLogoUrl,
  getBrandFaviconUrl,
  getBrandPrimaryColor,
} from "./config";

export { generateBrandCssVariables } from "./css-variables";

// NOTE: Server-only exports (cache.server.ts) should be imported directly
// from "~/lib/brand/cache.server" in server code, not from this barrel file.
// This prevents bundling server code into client bundles.
