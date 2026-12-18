// ============================================
// URL Utilities (Server-side)
// ============================================

import { getRestApiRoot } from "~/lib/rest/client.server";

/**
 * Host the API serves its assets from, with no API path attached. Photos come
 * back as paths rather than absolute URLs, so they are resolved against this.
 *
 * Built from the REST root, so assets always load from the host the data came
 * from. `getRestApiRoot` applies the trailing slash, version segment and
 * missing-variable rules, and the remaining `/storefront` path is stripped here.
 */
export function getApiBaseUrl(): string {
  return getRestApiRoot().replace(/\/storefront$/, "");
}

/**
 * Make a relative URL absolute by prepending the API base URL.
 * Only transforms relative URLs (starting with /); absolute URLs pass through.
 * 
 * @param url - The URL to transform
 * @param apiBaseUrl - Optional base URL (defaults to getApiBaseUrl())
 * @returns The absolute URL or null if input was null
 */
export function makeAbsoluteUrl(url: string | null | undefined, apiBaseUrl?: string): string | null {
  if (!url) return null;
  
  // Already absolute URL
  if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("data:")) {
    return url;
  }
  
  // Relative URL - prepend API base
  const base = apiBaseUrl ?? getApiBaseUrl();
  if (url.startsWith("/")) {
    return `${base}${url}`;
  }
  
  return url;
}
