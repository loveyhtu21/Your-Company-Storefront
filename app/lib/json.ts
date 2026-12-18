/**
 * A parsed JSON request or response body.
 *
 * `Request.json<T>()` and `Response.json<T>()` are generic with no default, so
 * a bare `.json()` infers `unknown` and every field read off it is a type
 * error. Passing `JsonBody` says what is true here: these are this app's own
 * `/api/*` handlers talking to each other, the fields carried vary with the
 * `intent` being dispatched, and nothing has validated the bytes. Where a body
 * does have one fixed shape, pass that shape instead — `.json<RestMe>()`.
 */
export type JsonBody = Record<string, any>;

/**
 * `{}` typed as a body, for the `.catch(() => emptyBody())` fallbacks. A bare
 * `{}` literal widens the result to `JsonBody | {}`, and reading any field off
 * that union fails on the `{}` side.
 */
export function emptyBody(): JsonBody {
  return {};
}
