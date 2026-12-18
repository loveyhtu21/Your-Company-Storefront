"use client";

import { reportApiError } from "./api-error";
import { type JsonBody } from "./json";

/**
 * Simple wrapped fetch that reports errors
 * Drop-in replacement for native fetch
 *
 * @example
 * const response = await apiFetch("/api/cart", {
 *   method: "POST",
 *   body: JSON.stringify(data)
 * });
 * // If response fails, toast shows automatically
 */
export async function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const url = typeof input === "string" ? input : input.toString();

  try {
    const response = await fetch(input, init);

    // Report HTTP errors (4xx, 5xx)
    if (!response.ok) {
      let message = response.statusText;

      // Try to extract error message from response
      try {
        const cloned = response.clone();
        const contentType = cloned.headers.get("content-type");

        if (contentType?.includes("application/json")) {
          const data = await cloned.json<JsonBody>();
          if (data.error) message = data.error;
          else if (data.message) message = data.message;
        } else {
          const text = await cloned.text();
          if (text) message = text.substring(0, 200);
        }
      } catch {
        // Ignore - use statusText as fallback
      }

      reportApiError(url, response.status, message, undefined, undefined);
    }

    return response;
  } catch (networkError) {
    // Report network errors
    reportApiError(url, 0, networkError, undefined, undefined);
    throw networkError;
  }
}

/**
 * Convenience methods for common HTTP verbs
 */
export const apiClient = {
  fetch: apiFetch,

  get: (endpoint: string, options?: Omit<RequestInit, "method">) =>
    apiFetch(endpoint, { ...options, method: "GET" }),

  post: (endpoint: string, body: unknown, options?: Omit<RequestInit, "method" | "body">) =>
    apiFetch(endpoint, {
      ...options,
      method: "POST",
      headers: { "Content-Type": "application/json", ...options?.headers },
      body: JSON.stringify(body),
    }),

  put: (endpoint: string, body: unknown, options?: Omit<RequestInit, "method" | "body">) =>
    apiFetch(endpoint, {
      ...options,
      method: "PUT",
      headers: { "Content-Type": "application/json", ...options?.headers },
      body: JSON.stringify(body),
    }),

  patch: (endpoint: string, body: unknown, options?: Omit<RequestInit, "method" | "body">) =>
    apiFetch(endpoint, {
      ...options,
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...options?.headers },
      body: JSON.stringify(body),
    }),

  delete: (endpoint: string, options?: Omit<RequestInit, "method">) =>
    apiFetch(endpoint, { ...options, method: "DELETE" }),
};
