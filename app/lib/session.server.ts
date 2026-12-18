import { createCookie } from "react-router";

// Session cookie configuration
const SESSION_SECRET = process.env.SESSION_SECRET || "skutally-dev-secret-change-in-production";

// Session duration: 365 days
const SESSION_MAX_AGE = 60 * 60 * 24 * 365;

// Only refresh session cookie once per day to reduce overhead
const SESSION_REFRESH_THRESHOLD = 60 * 60 * 24; // 24 hours in seconds

export const sessionCookie = createCookie("skutally_session", {
  httpOnly: true,
  path: "/",
  sameSite: "lax",
  secrets: [SESSION_SECRET],
  secure: process.env.NODE_ENV === "production",
  maxAge: SESSION_MAX_AGE,
});

/**
 * The shopper's Storefront REST API session (`/storefront/v1`). The access
 * token lasts an hour and is refreshed with the refresh token (30 days, single
 * use); see `~/lib/rest/shopper.server`.
 */
export interface RestTokens {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

export interface SessionData {
  /**
   * The REST access token, kept in step with `rest` (routes check it to tell a
   * signed-in shopper).
   */
  token: string;
  /** REST API tokens. Every session `getSession` returns has them. */
  rest?: RestTokens;
  /** ID of the user who originally authenticated - never changes during session */
  originalUserId: string;
  /** Contact ID if acting as a company contact, null if using personal account */
  activeContactId: string | null;
  /** Current active customer data (may be company when acting as contact) */
  user: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
    businessName?: string;
    intercomId?: string;
  };
  /** Timestamp when session was last refreshed (for rolling expiration) */
  lastRefreshed?: number;
}

/**
 * Get session data from request cookies
 */
export async function getSession(request: Request): Promise<SessionData | null> {
  const cookieHeader = request.headers.get("Cookie");
  const session = await sessionCookie.parse(cookieHeader);
  
  // A cookie without REST tokens, from an older version of the storefront,
  // reads as signed out and the shopper signs in again.
  if (!session || !session.token || !session.rest) {
    return null;
  }
  
  return session as SessionData;
}

/**
 * Create a session cookie header
 */
export async function createSession(data: SessionData): Promise<string> {
  // Set initial refresh timestamp
  const sessionWithTimestamp: SessionData = {
    ...data,
    lastRefreshed: Math.floor(Date.now() / 1000),
  };
  return sessionCookie.serialize(sessionWithTimestamp);
}

/**
 * Check if session should be refreshed (more than 24 hours since last refresh)
 */
export function shouldRefreshSession(session: SessionData): boolean {
  if (!session.lastRefreshed) {
    // Legacy session without timestamp - should refresh
    return true;
  }
  
  const now = Math.floor(Date.now() / 1000);
  const elapsed = now - session.lastRefreshed;
  
  return elapsed >= SESSION_REFRESH_THRESHOLD;
}

/**
 * Refresh session cookie to implement rolling expiration.
 * Only call this when shouldRefreshSession() returns true.
 * Returns Set-Cookie header value with updated timestamp.
 */
export async function refreshSession(session: SessionData): Promise<string> {
  const refreshedSession: SessionData = {
    ...session,
    lastRefreshed: Math.floor(Date.now() / 1000),
  };
  return sessionCookie.serialize(refreshedSession);
}

/**
 * Destroy the session (logout)
 */
export async function destroySession(): Promise<string> {
  return sessionCookie.serialize(null, { maxAge: 0 });
}

/**
 * Get the auth token from session
 */
export async function getTokenFromSession(request: Request): Promise<string | null> {
  const session = await getSession(request);
  return session?.token || null;
}

/**
 * Check if user is authenticated
 */
export async function isAuthenticated(request: Request): Promise<boolean> {
  const session = await getSession(request);
  return !!session?.token;
}

/**
 * Require authentication - throw redirect if not authenticated
 */
export async function requireAuth(request: Request): Promise<SessionData> {
  const session = await getSession(request);
  
  if (!session?.token) {
    throw new Response(null, {
      status: 302,
      headers: {
        Location: `/login?redirect=${encodeURIComponent(new URL(request.url).pathname)}`,
      },
    });
  }
  
  return session;
}
