import { restRequest, type RestRequestOptions, type RestResult } from "./client.server";
import { toSessionUser } from "./adapters";
import type { RestSession } from "./types";
import type { RestTokens, SessionData } from "~/lib/session.server";

/**
 * Requests made for the signed-in shopper, with the REST access token kept
 * fresh.
 *
 * The access token lasts an hour. It is refreshed shortly before it expires,
 * or when the API answers `401 token_expired`, and the request is repeated. A
 * refresh hands back a new pair and the old refresh token stops working; the
 * API treats a refresh token presented twice as stolen and ends the whole
 * session. So refreshes are single-flight: requests that hold the same refresh
 * token share one refresh, and its result is kept (for the refresh token's
 * lifetime) for requests that still carry the old cookie: they follow the chain
 * old → new → newer to the latest tokens instead of presenting a spent refresh
 * token. (This holds within one server process; several instances behind a load
 * balancer would need a shared store, and a restart makes such a request sign
 * in again.)
 */

const REFRESH_AHEAD_MS = 60_000;
// A successful rotation is remembered so a request still carrying the old
// cookie follows the chain to the live tokens. A spent refresh token is valid
// for its 30-day lifetime, so the memory outlives it.
const REFRESH_RESULT_TTL_MS = 31 * 24 * 60 * 60_000;

const refreshes = new Map<string, { promise: Promise<RestResult<RestSession>>; startedAt: number }>();

function refreshOnce(refreshToken: string): Promise<RestResult<RestSession>> {
  const now = Date.now();
  for (const [key, entry] of refreshes) {
    if (now - entry.startedAt > REFRESH_RESULT_TTL_MS) refreshes.delete(key);
  }
  const existing = refreshes.get(refreshToken);
  if (existing) return existing.promise;

  const promise = restRequest<RestSession>("POST", "/auth/sessions/refresh", { body: { refresh_token: refreshToken } });
  // Remember a rotation, never a failure: a blip (network, 429, 5xx) must not
  // pin a token to signed-out until the entry ages out. The next request
  // retries, and a genuinely spent token still answers a stable error.
  refreshes.set(refreshToken, { promise, startedAt: now });
  promise.then((result) => {
    if (result.error && result.error.code !== "invalid_token") refreshes.delete(refreshToken);
  }).catch(() => refreshes.delete(refreshToken));
  return promise;
}

export function restTokens(session: RestSession): RestTokens {
  return {
    accessToken: session.access_token,
    accessTokenExpiresAt: session.access_token_expires_at,
    refreshToken: session.refresh_token,
    refreshTokenExpiresAt: session.refresh_token_expires_at,
  };
}

/** The cookie session for a REST session (sign-in, refresh, company switch). */
export function sessionDataFrom(
  rest: RestSession,
  context: { originalUserId: string; activeContactId: string | null }
): SessionData {
  return {
    token: rest.access_token,
    rest: restTokens(rest),
    originalUserId: context.originalUserId,
    activeContactId: context.activeContactId,
    user: toSessionUser(rest.customer),
  };
}

function expiresSoon(tokens: RestTokens): boolean {
  const expiresAt = Date.parse(tokens.accessTokenExpiresAt);
  return Number.isNaN(expiresAt) || expiresAt - REFRESH_AHEAD_MS < Date.now();
}

const expiresSoonIso = (iso: string) => {
  const at = Date.parse(iso);
  return Number.isNaN(at) || at - REFRESH_AHEAD_MS < Date.now();
};

/** The latest tokens reachable from `refreshToken`, refreshing once more if they are about to expire. */
async function latestTokens(refreshToken: string): Promise<RestResult<RestSession>> {
  let result = await refreshOnce(refreshToken);
  const seen = new Set<string>([refreshToken]);
  while (!result.error && expiresSoonIso(result.data.access_token_expires_at) && !seen.has(result.data.refresh_token)) {
    seen.add(result.data.refresh_token);
    result = await refreshOnce(result.data.refresh_token);
  }
  return result;
}

async function refreshed(session: SessionData): Promise<SessionData | null> {
  if (!session.rest) return null;
  const result = await latestTokens(session.rest.refreshToken);
  if (result.error) return null;
  return { ...session, token: result.data.access_token, rest: restTokens(result.data) };
}

export interface ShopperRequestResult<T> {
  result: RestResult<T>;
  /** Set when the tokens were refreshed: the caller must save it in the cookie. */
  updatedSession: SessionData | null;
}

/**
 * A request for the signed-in shopper. Answers `401 no_rest_session` for a
 * session without REST tokens (`getSession` never returns one).
 */
export async function shopperRequest<T>(
  session: SessionData,
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  options: Omit<RestRequestOptions, "accessToken"> = {}
): Promise<ShopperRequestResult<T>> {
  if (!session.rest) {
    return {
      result: { data: null, error: { code: "no_rest_session", message: "No REST session.", status: 401 }, status: 401 },
      updatedSession: null,
    };
  }

  let current = session;
  let updatedSession: SessionData | null = null;

  if (expiresSoon(current.rest!)) {
    const next = await refreshed(current);
    if (!next) {
      return {
        result: { data: null, error: { code: "invalid_token", message: "Session expired.", status: 401 }, status: 401 },
        updatedSession: null,
      };
    }
    current = updatedSession = next;
  }

  let result = await restRequest<T>(method, path, { ...options, accessToken: current.rest!.accessToken });

  if (result.error?.code === "token_expired") {
    const next = await refreshed(current);
    if (next) {
      current = updatedSession = next;
      result = await restRequest<T>(method, path, { ...options, accessToken: current.rest!.accessToken });
    }
  }

  return { result, updatedSession };
}
