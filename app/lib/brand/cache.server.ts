// ============================================
// Brand Config Caching via HTTP Headers
// ============================================

/**
 * HTTP cache configuration for brand/tenant data.
 * 
 * Strategy: Use Cache-Control headers for CDN and browser caching.
 * This is simpler than server-side caching and works well with edge/CDN deployments.
 */

// Cache durations in seconds
export const CACHE_DURATIONS = {
  /** Brand config (colors, logos, etc.) - cache for 5 minutes */
  BRAND_CONFIG: 5 * 60,
  
  /** Static assets (images, fonts) - cache for 1 day */
  STATIC_ASSETS: 24 * 60 * 60,
  
  /** Product data - cache for 1 minute (inventory changes frequently) */
  PRODUCTS: 60,
  
  /** Account/session data - no caching (private) */
  PRIVATE: 0,
} as const;

// Stale-while-revalidate durations
export const SWR_DURATIONS = {
  /** Allow serving stale brand config for 1 hour while revalidating */
  BRAND_CONFIG: 60 * 60,
  
  /** Allow serving stale product data for 5 minutes */
  PRODUCTS: 5 * 60,
} as const;

/**
 * Cache control directives for different scenarios.
 */
export type CacheProfile = 
  | "brand"      // Brand config, logos, theme
  | "products"   // Product listings
  | "private"    // User-specific data (cart, orders)
  | "static"     // Static assets
  | "none";      // No caching

/**
 * Generate Cache-Control header value for a given profile.
 * 
 * @param profile - The caching profile to use
 * @param isAuthenticated - Whether the request is from an authenticated user
 * @returns Cache-Control header value
 */
export function getCacheControlHeader(
  profile: CacheProfile,
  isAuthenticated = false
): string {
  // Authenticated requests should generally not be cached publicly
  // But some data like brand config can still be cached
  
  switch (profile) {
    case "brand":
      // Brand config is public and can be cached by CDN
      // Use stale-while-revalidate for better UX
      return [
        "public",
        `max-age=${CACHE_DURATIONS.BRAND_CONFIG}`,
        `s-maxage=${CACHE_DURATIONS.BRAND_CONFIG}`,
        `stale-while-revalidate=${SWR_DURATIONS.BRAND_CONFIG}`,
      ].join(", ");
    
    case "products":
      // Product data can be cached but should revalidate quickly
      return [
        isAuthenticated ? "private" : "public",
        `max-age=${CACHE_DURATIONS.PRODUCTS}`,
        `stale-while-revalidate=${SWR_DURATIONS.PRODUCTS}`,
      ].join(", ");
    
    case "private":
      // User-specific data must not be cached
      return "private, no-cache, no-store, must-revalidate";
    
    case "static":
      // Static assets can be cached aggressively
      return [
        "public",
        `max-age=${CACHE_DURATIONS.STATIC_ASSETS}`,
        "immutable",
      ].join(", ");
    
    case "none":
    default:
      return "no-cache";
  }
}

/**
 * Generate Vary header for proper cache key differentiation.
 * Important for CDN caching when responses vary by certain headers.
 */
export function getVaryHeader(includeAuth = false): string {
  const varyHeaders = ["Accept-Encoding"];
  
  if (includeAuth) {
    varyHeaders.push("Cookie");
  }
  
  return varyHeaders.join(", ");
}

/**
 * Create headers object with caching directives.
 * 
 * @param profile - The caching profile
 * @param isAuthenticated - Whether user is authenticated
 * @returns Headers object with Cache-Control and Vary
 */
export function createCacheHeaders(
  profile: CacheProfile,
  isAuthenticated = false
): Headers {
  const headers = new Headers();
  
  headers.set("Cache-Control", getCacheControlHeader(profile, isAuthenticated));
  headers.set("Vary", getVaryHeader(profile === "private" || isAuthenticated));
  
  return headers;
}

/**
 * Merge cache headers into an existing Response.
 * 
 * @param response - The response to add headers to
 * @param profile - The caching profile
 * @param isAuthenticated - Whether user is authenticated
 * @returns New response with cache headers
 */
export function withCacheHeaders(
  response: Response,
  profile: CacheProfile,
  isAuthenticated = false
): Response {
  const cacheHeaders = createCacheHeaders(profile, isAuthenticated);
  
  // Clone response with new headers
  const newHeaders = new Headers(response.headers);
  newHeaders.set("Cache-Control", cacheHeaders.get("Cache-Control")!);
  newHeaders.set("Vary", cacheHeaders.get("Vary")!);
  
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: newHeaders,
  });
}

/**
 * Generate ETag from brand config for conditional requests.
 * Enables 304 Not Modified responses for unchanged content.
 * 
 * @param config - The brand config object (any serializable object)
 * @returns ETag header value
 */
export function generateBrandETag(config: unknown): string {
  // Create a simple hash from the config
  const configString = JSON.stringify(config);
  let hash = 0;
  
  for (let i = 0; i < configString.length; i++) {
    const char = configString.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  
  return `"brand-${Math.abs(hash).toString(16)}"`;
}

/**
 * Check if request has matching ETag (for 304 response).
 * 
 * @param request - The incoming request
 * @param etag - The current ETag value
 * @returns True if ETag matches (content unchanged)
 */
export function isETagMatch(request: Request, etag: string): boolean {
  const ifNoneMatch = request.headers.get("If-None-Match");
  
  if (!ifNoneMatch) {
    return false;
  }
  
  // Handle multiple ETags in header
  const tags = ifNoneMatch.split(",").map(t => t.trim());
  return tags.includes(etag) || tags.includes("*");
}
