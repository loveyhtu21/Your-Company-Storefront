import { createHash, createHmac, randomUUID } from "crypto";

/**
 * Client for the Skutally Storefront REST API (`/storefront/v1`).
 *
 * Server-only: it holds the storefront key and signing secret. The pair is
 * created in the backoffice under Settings > Account > Storefronts (one per
 * storefront; the secret is shown once, at creation). An account-level API
 * key answers 401 on every call. Every request is
 * signed as the API requires (architecture document, section 5.5):
 *
 *   X-API-KEY              the storefront key       (SKUTALLY_API_KEY)
 *   X-Skutally-Timestamp   now, in Unix seconds
 *   X-Skutally-Nonce       a new UUID per request
 *   X-Skutally-Signature   hex(HMAC-SHA256(SKUTALLY_API_SECRET_KEY,
 *                            timestamp.nonce.METHOD.path.sorted_query.sha256_hex(body)))
 */

export interface RestError {
  /** Stable machine-readable code, e.g. `unauthorized`, `token_expired`, `validation_failed`. */
  code: string;
  message: string;
  status: number;
  details?: Array<{ field: string; code: string; message: string }>;
  requestId?: string;
}

export type RestResult<T> =
  | { data: T; error: null; status: number }
  | { data: null; error: RestError; status: number };

export interface RestRequestOptions {
  /** JSON body; sent exactly as signed. */
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  /** The shopper's access token, sent as `Authorization: Bearer`. */
  accessToken?: string | null;
  /** Extra headers, e.g. `Idempotency-Key` or `X-Order-Access-Token`. */
  headers?: Record<string, string>;
  /** Return the whole response body (`data`, `meta`, `included`, `links`) instead of `data`. */
  raw?: boolean;
  /** Abort after this long (default 20s — payment confirmations can be slow). */
  timeoutMs?: number;
  /**
   * REST API version for this call, e.g. `"v2"`. Defaults to the pinned
   * `SKUTALLY_REST_API_VERSION`. Set it only to move one endpoint onto a new
   * version during a migration window; normally leave it unset.
   */
  version?: string;
}

const DEFAULT_TIMEOUT_MS = 20_000;

/** The default API version, pinned by env. A call can override it per request. */
function defaultRestVersion(): string {
  return process.env.SKUTALLY_REST_API_VERSION || "v1";
}

/**
 * Root of the REST API, without the version segment (e.g. `…/storefront`). The
 * version is composed on per request, so the whole app moves versions in one
 * place and a call can pin a different one during a migration.
 *
 * Resolved at request time, not module load: a load-time throw breaks typegen
 * and the build.
 */
export function getRestApiRoot(): string {
  // For backward compatibility the root may still carry a trailing version
  // (`…/storefront/v1`); that segment is stripped and recomposed.
  const explicit = process.env.SKUTALLY_REST_API_URL;
  if (explicit) return explicit.replace(/\/+$/, "").replace(/\/v\d+$/, "");

  // Nothing configured. Only the dev server may fall back to localhost;
  // anywhere else, fail loudly rather than silently calling the wrong host.
  // The test is `import.meta.env.DEV`, not `NODE_ENV`: `wrangler.jsonc` pins
  // NODE_ENV to "production" for every deployment, so the generated Env types
  // give it that one literal value and a comparison against "development"
  // reads as always-false.
  if (import.meta.env.DEV) return "http://localhost:3000/storefront";
  throw new Error(
    "SKUTALLY_REST_API_URL is not set. Set it to the Storefront REST API root, e.g. https://your-store-host/storefront.",
  );
}

/**
 * Base URL for a version of the REST API (`<root>/<version>`). Defaults to the
 * pinned `SKUTALLY_REST_API_VERSION` (or `v1`); pass `version` to override.
 */
export function getRestApiUrl(version?: string): string {
  return `${getRestApiRoot()}/${version || defaultRestVersion()}`;
}

// Ruby's URI.encode_www_form_component, which the API uses: a space becomes
// "+", and everything but letters, digits and * - . _ is percent-encoded.
function encodeComponent(value: string): string {
  return encodeURIComponent(value)
    .replace(
      /[!'()~]/g,
      (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
    )
    .replace(/%20/g, "+");
}

/** Query pairs, sorted by name then value, encoded as the API signs them. */
export function sortedQuery(params: URLSearchParams): string {
  const pairs = [...params.entries()];
  pairs.sort(([a, x], [b, y]) =>
    a === b ? (x < y ? -1 : x > y ? 1 : 0) : a < b ? -1 : 1,
  );
  return pairs
    .map(([k, v]) => `${encodeComponent(k)}=${encodeComponent(v)}`)
    .join("&");
}

export function signedHeaders(
  method: string,
  url: URL,
  body: string,
): Record<string, string> {
  // Checked at request time, not module load: a load-time throw breaks typegen
  // and the build. A blank key would sign anyway and render an empty storefront.
  const apiKey = process.env.SKUTALLY_API_KEY;
  if (!apiKey)
    throw new Error(
      "SKUTALLY_API_KEY is not set. Set it to the storefront's API key from Settings > Account > Storefronts (not the account-level key, which the REST API rejects).",
    );
  const secret = process.env.SKUTALLY_API_SECRET_KEY;
  if (!secret)
    throw new Error(
      "SKUTALLY_API_SECRET_KEY is not set. Set it to the storefront's signing secret from Settings > Account > Storefronts (shown once when the storefront key is created).",
    );
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = randomUUID();
  const bodyHash = createHash("sha256").update(body).digest("hex");
  const stringToSign = [
    timestamp,
    nonce,
    method.toUpperCase(),
    url.pathname,
    sortedQuery(url.searchParams),
    bodyHash,
  ].join(".");

  return {
    "X-API-KEY": apiKey,
    "X-Skutally-Timestamp": timestamp,
    "X-Skutally-Nonce": nonce,
    "X-Skutally-Signature": createHmac("sha256", secret)
      .update(stringToSign)
      .digest("hex"),
  };
}

function buildUrl(
  path: string,
  query?: RestRequestOptions["query"],
  version?: string,
): URL {
  const url = new URL(
    getRestApiUrl(version) + (path.startsWith("/") ? path : `/${path}`),
  );
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== null && value !== undefined && value !== "")
      url.searchParams.append(key, String(value));
  }
  return url;
}

/**
 * One signed request. A network failure or timeout comes back as
 * `{ error: { code: "network_error", status: 0 } }`; missing credentials
 * throw (see `signedHeaders`), so a misconfigured deploy fails loudly.
 */
export async function restRequest<T>(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  options: RestRequestOptions = {},
): Promise<RestResult<T>> {
  const url = buildUrl(path, options.query, options.version);
  // Build the JSON text once: the signature covers these exact bytes.
  const body = options.body === undefined ? "" : JSON.stringify(options.body);
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...signedHeaders(method, url, body),
  };
  if (body) headers["Content-Type"] = "application/json";
  if (options.accessToken)
    headers.Authorization = `Bearer ${options.accessToken}`;
  Object.assign(headers, options.headers || {});

  // The timeout signal also governs reading the body, so text() sits inside
  // the try: a stall after the headers arrive must not hang the loader either.
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body || undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    text = await response.text();
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      console.error(
        `[REST ${method}] ${url.pathname} timed out after ${timeoutMs}ms`,
      );
      return {
        data: null,
        error: {
          code: "network_error",
          message: `The store API did not answer within ${timeoutMs / 1000} seconds.`,
          status: 0,
        },
        status: 0,
      };
    }
    console.error(`[REST ${method}] ${url.pathname} failed:`, error);
    return {
      data: null,
      error: {
        code: "network_error",
        message: "Could not reach the store API.",
        status: 0,
      },
      status: 0,
    };
  }

  let json: any = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (!response.ok) {
    const apiError = json?.error;
    const error: RestError = {
      code: apiError?.code || "http_error",
      message: apiError?.message || response.statusText || "Request failed",
      status: response.status,
      details: apiError?.details,
      requestId: apiError?.request_id,
    };
    if (response.status >= 500)
      console.error(
        `[REST ${method}] ${url.pathname} → ${response.status}`,
        error,
      );
    return { data: null, error, status: response.status };
  }

  // Every success carries a `{ data }` body; a bodyless response falls back to null.
  return {
    data: ((options.raw ? json : json?.data) ?? null) as T,
    error: null,
    status: response.status,
  };
}

/**
 * A REST error in the shape `ApiErrorProvider` shows as a toast. Routes return
 * it under the `apiError` key that provider reads.
 */
export function toApiErrorInfo(error: RestError, callName: string) {
  return {
    callName,
    callType: callName.startsWith("GET ")
      ? ("Read" as const)
      : ("Write" as const),
    message: error.message,
    status: error.status || 500,
  };
}
