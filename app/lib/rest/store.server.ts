import { restRequest } from "./client.server";
import { toAccount } from "./adapters";
import type { RestStorefront } from "./types";
import type { RestError } from "./client.server";

/**
 * Store data every page reads (REST "Home" section), in the shape the
 * storefront already uses.
 */

// GET /storefront is read on every page render but the API serves it with
// Cache-Control max-age=60, so one copy per store (keyed by API key) is held
// for 60 seconds. A failed refetch serves the last good copy: a blip on the
// API must not take down every page. Errors are never cached.
const STORE_CACHE_TTL_MS = 60_000;
const storeCache = new Map<string, { data: RestStorefront; fetchedAt: number }>();

/** GET /storefront, as the `account` shape the screens read (see toAccount). */
export async function fetchAccount(): Promise<{ account: ReturnType<typeof toAccount> | null; error: RestError | null }> {
  const key = process.env.SKUTALLY_API_KEY || "";
  const cached = storeCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < STORE_CACHE_TTL_MS) return { account: toAccount(cached.data), error: null };

  const result = await restRequest<RestStorefront>("GET", "/storefront");
  if (result.error) {
    if (cached) {
      console.warn(`[REST] GET /storefront failed (${result.error.code}); serving the cached copy.`);
      return { account: toAccount(cached.data), error: null };
    }
    return { account: null, error: result.error };
  }
  storeCache.set(key, { data: result.data, fetchedAt: Date.now() });
  return { account: toAccount(result.data), error: null };
}
