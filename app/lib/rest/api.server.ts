import { getSession, type SessionData } from "~/lib/session.server";
import { restRequest, type RestError, type RestResult } from "./client.server";
import { shopperRequest } from "./shopper.server";
import {
  toAccount,
  toAddress,
  toCart,
  toCartItem,
  toCustomer,
  toList,
  toMe,
  toMoney,
  toNamed,
  toOrder,
  toPayment,
  toPaymentMethod,
  toProduct,
  toVariant,
  emptyList,
} from "./adapters";
import type { RestMe, RestStorefront } from "./types";

/**
 * The storefront's calls to the Storefront REST API (`/storefront/v1`), one
 * function per thing a screen needs: `getCart(api)`, `placeOrder(api, {...})`.
 *
 * Each one answers `{ data, error }`. `data` is the thing asked for, in the
 * shape the screens read (see `./adapters`): `getCart` answers the cart, a
 * list call answers a `List`. `error` is an `ApiCallError` a route can return to
 * `ApiErrorProvider` as-is. None of them throws: a failure, or a bug, comes
 * back as `error`.
 *
 * Someone who is not signed in opens one order, and pays it, with that
 * order's access token: the `?t=` on the payment link Skutally copies, which
 * the pages pass on (see `orderAccessHeaders`). A legacy link with no `?t=`
 * still opens the order from its id alone, but only while it owes money and
 * only as the API's reduced payable summary — enough to recognise the invoice
 * and pay it, nothing that identifies the buyer. Once the balance is settled
 * the id answers 404.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
type Params = Record<string, Json>;
type Handled = { data: Json; error: RestError | null };

/** A failed call, in the shape `ApiErrorProvider` shows as a toast. */
export interface ApiCallError {
  callName: string;
  callType: "Read" | "Write";
  message: string;
  status: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ApiResult<T = any> = { data: T | null; error: ApiCallError | null };

/** The request's shopper (if any) and URL, for the calls made while answering it. */
export interface ApiClient {
  session: SessionData | null;
  url: URL;
  /** Set when a REST token refresh happened during this request. */
  updatedSession: SessionData | null;
}

/**
 * `anonymous: true` for routes that deliberately ask without the shopper (the
 * product page shows the store's prices, the sitemap and manifest are public).
 */
export async function createApiClient(request: Request, options: { anonymous?: boolean } = {}): Promise<ApiClient> {
  const session = options.anonymous ? null : await getSession(request);
  return { session, url: new URL(request.url), updatedSession: null };
}

// ---------------------------------------------------------------------------
// Running a call
// ---------------------------------------------------------------------------

/**
 * Runs one call and reports it as `{ data, error }`. Client errors answer 400
 * and server errors 500, the statuses the pages and the browser expect; the
 * message is the API's own.
 */
async function run(name: string, type: "Read" | "Write", call: () => Promise<Handled>): Promise<ApiResult> {
  let result: Handled;
  try {
    result = await call();
  } catch (error) {
    console.error(`[REST] ${name} failed:`, error);
    result = failed({ code: "internal_error", message: "An unexpected error occurred.", status: 500 });
  }
  if (!result.error) return { data: result.data, error: null };
  if (type === "Write") console.error(`[REST ${type}] ${name} failed:`, result.error);
  const status = result.error.status >= 500 || result.error.status === 0 ? 500 : 400;
  return { data: result.data, error: { callName: name, callType: type, message: result.error.message, status } };
}

const read = (name: string, call: () => Promise<Handled>) => run(name, "Read", call);
const write = (name: string, call: () => Promise<Handled>) => run(name, "Write", call);

const hasRest = (c: ApiClient) => !!c.session?.rest;

/** A request for the signed-in shopper (refreshing the access token if needed). */
async function asShopper<T>(
  c: ApiClient,
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  opts: { body?: unknown; query?: Params; headers?: Record<string, string>; raw?: boolean } = {}
): Promise<RestResult<T>> {
  const session = c.updatedSession || c.session!;
  const { result, updatedSession } = await shopperRequest<T>(session, method, path, opts);
  if (updatedSession) c.updatedSession = updatedSession;
  return result;
}

const idempotencyKey = () => crypto.randomUUID();

// A charge keyed on the thing it charges (the payment intent, the order) so a
// retry of the same submission replays the first answer instead of charging
// twice. A cart checkout has no such stable anchor and empties on success, so
// its lost-response retry fails safe (cart_empty) under a fresh key.
const chargeKey = (prefix: string, anchor: string | null | undefined): string =>
  anchor ? `${prefix}:${anchor}`.slice(0, 255) : idempotencyKey();

/** A signed request with extra headers: as the shopper when signed in, else as the store. */
async function withHeaders<T>(c: ApiClient, method: "GET" | "POST", path: string, body: unknown, headers: Record<string, string>, raw = false): Promise<RestResult<T>> {
  if (hasRest(c)) return asShopper<T>(c, method, path, { body, headers, raw });
  return restRequest<T>(method, path, { body, headers, raw });
}

/** A REST response's whole body (data, meta, included, links): lists need `meta`. */
async function fetchList(c: ApiClient, path: string, query: Params): Promise<{ body: Json; error: RestError | null }> {
  const r = hasRest(c) ? await asShopper<Json>(c, "GET", path, { query, raw: true }) : await restRequest<Json>("GET", path, { query, raw: true });
  return r.error ? { body: null, error: r.error } : { body: r.data, error: null };
}

/** The list screens ask for at most 20 at a time. */
const pageSize = (first: Json) => Math.min(Number(first) > 0 ? Number(first) : 20, 20);

const done = (data: Json): Handled => ({ data, error: null });
const failed = (error: RestError): Handled => ({ data: null, error });

/** What a shopper call answers when nobody is signed in. */
const signedOut = (): Handled => failed({ code: "unauthorized", message: "Please sign in to continue.", status: 401 });

/**
 * The order access token of a payment link: passed by the page that holds it
 * (`orderAccessToken`), or on this request's own URL (`?t=`).
 */
function orderAccessHeaders(c: ApiClient, p: Params): Record<string, string> {
  const token = p.orderAccessToken || c.url.searchParams.get("t");
  return token ? { "X-Order-Access-Token": String(token) } : {};
}

async function shopperCart(c: ApiClient) {
  const r = await asShopper<Json>(c, "GET", "/cart");
  return r.error ? { cart: null, error: r.error } : { cart: r.data, error: null };
}

/** The line for a variant (or by id) in the shopper's cart. */
async function findLineId(c: ApiClient, lineId: string | null | undefined, variantId: string | null | undefined, fallBackToVariant: boolean) {
  const { cart } = await shopperCart(c);
  const lines: Json[] = cart?.line_items || [];
  if (lineId) {
    const byId = lines.find((l) => l.id === lineId);
    if (byId || !fallBackToVariant) return byId?.id ?? null;
  }
  return lines.find((l) => l.variant?.id === variantId)?.id ?? null;
}


// ---------------------------------------------------------------------------
// Store and catalog
// ---------------------------------------------------------------------------

/** The store: payment wiring and pick-up locations. */
export const getAccount = (_c: ApiClient) =>
  read("getAccount", async () => {
    const r = await restRequest<RestStorefront>("GET", "/storefront");
    return r.error ? failed(r.error) : done(toAccount(r.data));
  });

/** One page of the catalog: a `List` of variants. */
export const getVariants = (c: ApiClient, p: Params = {}) =>
  read("getVariants", async () => {
    const sort = p.sortColumn ? (String(p.sortDirection || "").toLowerCase() === "asc" ? p.sortColumn : `-${p.sortColumn}`) : undefined;
    const r = await fetchList(c, "/variants", {
      q: p.searchText || undefined,
      location_id: p.locationId,
      product_type_id: p.productTypeId,
      make_id: p.makeId,
      model_id: p.modelId,
      year: p.year,
      sub_model_id: p.subModelId,
      in_stock: p.withStockOnly,
      shippable: p.canBeShipped,
      sort,
      "page[size]": pageSize(p.first),
      "page[after]": p.after || undefined,
    });
    return r.error ? failed(r.error) : done(toList(r.body, toVariant));
  });

/** One variant with its product; `null` when it does not exist. */
export const getVariant = (c: ApiClient, p: { id: string; locationId?: string | null }) =>
  read("getVariant", async () => {
    const raw = await fetchList(c, `/variants/${encodeURIComponent(p.id)}`, { location_id: p.locationId, include: "product" });
    if (raw.error) return raw.error.code === "not_found" ? done(null) : failed(raw.error);
    const product = raw.body.included?.product;
    return done({ ...toVariant(raw.body.data), product: product ? toProduct(product) : null });
  });

/** A `List` of product types. */
export const getProductTypes = (c: ApiClient, p: Params = {}) =>
  read("getProductTypes", async () => {
    const r = await fetchList(c, "/product-types", { q: p.query || undefined, "page[size]": pageSize(p.first), "page[after]": p.after || undefined });
    return r.error ? failed(r.error) : done(toList(r.body, toNamed));
  });

/** A `List` of vehicle makes. */
export const getMakes = (c: ApiClient, p: Params = {}) =>
  read("getMakes", async () => {
    const r = await fetchList(c, "/makes", { q: p.query || undefined, "page[size]": pageSize(p.first), "page[after]": p.after || undefined });
    return r.error ? failed(r.error) : done(toList(r.body, toNamed));
  });

/** A `List` of a make's models; empty for no make or an unknown one. */
export const getModels = (c: ApiClient, p: Params = {}) =>
  read("getModels", async () => {
    if (!p.makeId) return done(emptyList());
    const r = await fetchList(c, `/makes/${encodeURIComponent(p.makeId)}/models`, { q: p.query || undefined, "page[size]": pageSize(p.first), "page[after]": p.after || undefined });
    if (r.error?.code === "not_found") return done(emptyList());
    return r.error ? failed(r.error) : done(toList(r.body, toNamed));
  });

/** A model's years; empty for no model or an unknown one. */
export const getYears = (_c: ApiClient, p: Params = {}) =>
  read("getYears", async () => {
    if (!p.modelId) return done([]);
    const r = await restRequest<string[]>("GET", `/models/${encodeURIComponent(p.modelId)}/years`);
    if (r.error?.code === "not_found") return done([]);
    return r.error ? failed(r.error) : done(r.data);
  });

/** A `List` of a model's sub-models. */
export const getSubModels = (c: ApiClient, p: Params = {}) =>
  read("getSubModels", async () => {
    const r = await fetchList(c, "/sub-models", { model_id: p.modelId || undefined, year: p.year || undefined, "page[size]": pageSize(p.first) });
    return r.error ? failed(r.error) : done(toList(r.body, toNamed));
  });

// ---------------------------------------------------------------------------
// Shopper
// ---------------------------------------------------------------------------

/** The signed-in shopper (`{ customer, contact }`); `null` when nobody is signed in. */
export const getMe = (c: ApiClient) =>
  read("getMe", async () => {
    if (!hasRest(c)) return done(null);
    const r = await asShopper<RestMe>(c, "GET", "/me");
    return r.error ? failed(r.error) : done(toMe(r.data));
  });

/** Updates the shopper's name, email and phone; answers the customer. */
export const updateCustomer = (c: ApiClient, p: Params) =>
  write("updateCustomer", async () => {
    if (!hasRest(c)) return signedOut();
    const r = await asShopper<Json>(c, "PATCH", "/me", {
      body: { first_name: p.firstName ?? null, last_name: p.lastName ?? null, email: p.email ?? null, phone_number: p.phoneNumber ?? null },
    });
    return r.error ? failed(r.error) : done(toCustomer(r.data));
  });

/** Adds an address; answers it. */
export const addCustomerAddress = (c: ApiClient, p: Params) =>
  write("addCustomerAddress", async () => {
    if (!hasRest(c)) return signedOut();
    const r = await asShopper<Json>(c, "POST", "/me/addresses", {
      body: { address1: p.address1, address2: p.address2 ?? null, city: p.city, state: p.state, zip_code: p.zipCode, country_code: p.countryCode, name: p.name ?? null },
    });
    return r.error ? failed(r.error) : done(toAddress(r.data));
  });

/** Updates an address; answers it. */
export const updateCustomerAddress = (c: ApiClient, p: Params) =>
  write("updateCustomerAddress", async () => {
    if (!hasRest(c)) return signedOut();
    const body: Params = {
      address1: p.address1, address2: p.address2, city: p.city, state: p.state, country_code: p.countryCode,
      name: p.name, zip_code: p.zipCode, is_primary: p.isPrimary,
    };
    const r = await asShopper<Json>(c, "PATCH", `/me/addresses/${encodeURIComponent(p.id)}`, { body });
    return r.error ? failed(r.error) : done(toAddress(r.data));
  });

/** Renames a saved card; answers it. */
export const updateCustomerPaymentMethod = (c: ApiClient, p: Params) =>
  write("updateCustomerPaymentMethod", async () => {
    if (!hasRest(c)) return signedOut();
    const r = await asShopper<Json>(c, "PATCH", `/me/payment-methods/${encodeURIComponent(p.customerPaymentMethodId)}`, { body: { name: p.name ?? null } });
    return r.error ? failed(r.error) : done(toPaymentMethod(r.data));
  });

/** Removes a saved card; answers `true`. */
export const removeCustomerPaymentMethod = (c: ApiClient, p: Params) =>
  write("removeCustomerPaymentMethod", async () => {
    if (!hasRest(c)) return signedOut();
    const r = await asShopper<Json>(c, "DELETE", `/me/payment-methods/${encodeURIComponent(p.customerPaymentMethodId)}`);
    return r.error ? failed(r.error) : done(true);
  });

/**
 * A zero-dollar North storage session, so the shopper can add a card on file
 * from their profile; nothing is charged. Answers `{ token }`.
 */
export const createNorthStorageSession = (c: ApiClient) =>
  write("createNorthStorageSession", async () => {
    if (!hasRest(c)) return signedOut();
    const r = await asShopper<Json>(c, "POST", "/me/payment-methods/north-sessions");
    return r.error ? failed(r.error) : done({ token: r.data.token });
  });

/** Saves the card entered into a North storage session; answers it. */
export const addNorthCustomerPaymentMethod = (c: ApiClient, p: Params) =>
  write("addNorthCustomerPaymentMethod", async () => {
    if (!hasRest(c)) return signedOut();
    const r = await withHeaders<Json>(c, "POST", "/me/payment-methods", { gateway: "north", session_token: p.sessionToken, name: p.name ?? null }, { "Idempotency-Key": idempotencyKey() });
    return r.error ? failed(r.error) : done(toPaymentMethod(r.data));
  });

// ---------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------

/** The shopper's cart. */
export const getCart = (c: ApiClient) =>
  read("getCart", async () => {
    if (!hasRest(c)) return signedOut();
    const { cart, error } = await shopperCart(c);
    return error ? failed(error) : done(toCart(cart));
  });

/** Adds a variant to the cart. Answers `{ cart, cartLineItem }`. */
export const addCartItem = (c: ApiClient, p: Params) =>
  write("addCartItem", async () => {
    if (!hasRest(c)) return signedOut();
    const r = await asShopper<Json>(c, "POST", "/cart/items", { body: { variant_id: p.variantId, quantity: p.quantity } });
    if (r.error) return failed(r.error);
    const { cart, error } = await shopperCart(c);
    if (error) return failed(error);
    const shaped = toCart(cart);
    return done({ cart: shaped, cartLineItem: toCartItem(r.data, cart) });
  });

/** Sets a line's quantity. Answers `{ cart, cartLineItem }`. */
export const updateCartItem = (c: ApiClient, p: Params) =>
  write("updateCartItem", async () => {
    if (!hasRest(c)) return signedOut();
    const lineId = await findLineId(c, p.cartLineItemId, p.variantId, false);
    if (!lineId) {
      return failed({ code: "not_found", message: "Cart item not found. The item may have been removed or does not exist in your cart.", status: 404 });
    }
    const r = await asShopper<Json>(c, "PATCH", `/cart/items/${encodeURIComponent(lineId)}`, { body: { quantity: p.quantity } });
    if (r.error) return failed(r.error);
    const { cart, error } = await shopperCart(c);
    if (error) return failed(error);
    const shaped = toCart(cart);
    return done({ cart: shaped, cartLineItem: toCartItem(r.data, cart) });
  });

/** Removes a line; one already gone counts as removed. Answers the cart. */
export const removeCartItem = (c: ApiClient, p: Params) =>
  write("removeCartItem", async () => {
    if (!hasRest(c)) return signedOut();
    const lineId = await findLineId(c, p.cartLineItemId, p.variantId, true);
    if (lineId) {
      const r = await asShopper<Json>(c, "DELETE", `/cart/items/${encodeURIComponent(lineId)}`);
      if (r.error && r.error.code !== "not_found") return failed(r.error);
    }
    const { cart, error } = await shopperCart(c);
    return error ? failed(error) : done(toCart(cart));
  });

/** Empties the cart. Answers the (empty) cart. */
export const emptyCart = (c: ApiClient) =>
  write("emptyCart", async () => {
    if (!hasRest(c)) return signedOut();
    const r = await asShopper<Json>(c, "DELETE", "/carts");
    if (r.error) return failed(r.error);
    const { cart, error } = await shopperCart(c);
    return error ? failed(error) : done(toCart(cart));
  });

// ---------------------------------------------------------------------------
// Checkout and payments
// ---------------------------------------------------------------------------

/** Pick-up locations and shipping rates for the cart. */
export const getCheckoutOptions = (c: ApiClient, p: Params = {}) =>
  read("getCheckoutOptions", async () => {
    if (!hasRest(c)) return signedOut();
    const r = await asShopper<Json>(c, "GET", "/checkout/options", { query: { destination_address_id: p.destinationAddressId || undefined } });
    if (r.error) return failed(r.error);
    return done({
      shippingEnabled: r.data.shipping_enabled,
      shippingRates: r.data.shipping_rates.map((s: Json) => ({ id: s.id, description: s.description, price: toMoney(s.price) })),
      shippingRateErrors: r.data.shipping_rate_errors,
      locations: r.data.locations.map((l: Json) => ({
        id: l.id,
        name: l.name,
        pickUpCartEnabled: l.pick_up_cart_enabled,
        address: l.address ? toAddress(l.address) : null,
      })),
    });
  });

/**
 * Sets how the cart is fulfilled. Answers `{ cart, orderPreview,
 * paymentIntentClientSecret, customerSessionClientSecret }`.
 */
export const updateCartCheckout = (c: ApiClient, p: Params) =>
  write("updateCartCheckout", async () => {
    if (!hasRest(c)) return signedOut();
    const r = await asShopper<Json>(c, "PATCH", "/cart", {
      body: {
        destination_type: p.destinationType,
        location_id: p.locationId ?? null,
        destination_address_id: p.destinationAddressId ?? null,
        shipping_rate_id: p.shippingRateId ?? null,
      },
    });
    if (r.error) return failed(r.error);
    const preview = r.data.order_preview;
    return done({
      cart: toCart(r.data),
      orderPreview: { subtotal: toMoney(preview.subtotal), totalTax: toMoney(preview.total_tax), totalShipping: toMoney(preview.total_shipping), total: toMoney(preview.total) },
      paymentIntentClientSecret: r.data.stripe?.payment_intent_client_secret ?? null,
      customerSessionClientSecret: r.data.stripe?.customer_session_client_secret ?? null,
    });
  });

/**
 * Pays: the cart (signed in), or an existing order by `salesOrderId`. Someone
 * not signed in pays only an existing order: with its access token (a payment
 * link), or from its id alone (a legacy link with no ?t=) while the order
 * still owes money — the API's accessible_order! gate decides. An id-only
 * caller gets back the reduced payable summary plus a payment receipt, and no
 * order access token. Answers `{ salesOrder, cart, payment }`.
 */
export const placeOrder = (c: ApiClient, p: Params) =>
  write("placeOrder", async () => {
    const access = orderAccessHeaders(c, p);
    if (!hasRest(c) && !p.salesOrderId) return signedOut();
    const body: Params = {
      sales_order_id: p.salesOrderId ?? null,
      pay_with_terms: p.payWithTerms ?? null,
      payment_method_id: p.paymentMethodId ?? null,
      card_token: p.cardToken ?? null,
      customer_payment_method_id: p.customerPaymentMethodId ?? null,
      postal: p.postal ?? null,
      save_payment_data: p.savePaymentData ?? null,
    };
    const r = await withHeaders<Json>(c, "POST", "/orders", body, { "Idempotency-Key": chargeKey("place-order", p.salesOrderId), ...access }, true);
    if (r.error) return failed(r.error);
    const raw = r.data?.data;
    const cart = r.data?.included?.cart;
    return done({
      salesOrder: toOrder(raw),
      cart: cart ? { id: cart.id, totalItems: cart.total_items } : null,
      payment: toPayment(raw.payment),
    });
  });

/**
 * A North checkout session to pay with. Like `placeOrder`: an existing order
 * opens with its token or, while it owes money, from its id alone; only the
 * cart path needs a shopper. Answers `{ token }`.
 */
export const createNorthCheckoutSession = (c: ApiClient, p: Params = {}) =>
  write("createNorthCheckoutSession", async () => {
    const access = orderAccessHeaders(c, p);
    if (!hasRest(c) && !p.salesOrderId) return signedOut();
    const r = await withHeaders<Json>(c, "POST", "/payments/north/sessions", { sales_order_id: p.salesOrderId ?? null }, { "Idempotency-Key": chargeKey("north-session", p.salesOrderId), ...access });
    return r.error ? failed(r.error) : done({ token: r.data.token });
  });

/** Turns the cart into a quote (a draft order). Answers `{ salesOrder, cart }`. */
export const requestQuote = (c: ApiClient) =>
  write("requestQuote", async () => {
    if (!hasRest(c)) return signedOut();
    const r = await asShopper<Json>(c, "POST", "/cart/quote-requests", { raw: true });
    if (r.error) return failed(r.error);
    const order = r.data?.data;
    const cart = r.data?.included?.cart;
    return done({
      salesOrder: { id: order.id, formattedNumber: order.formatted_number, status: order.status, isDraft: order.is_draft, total: toMoney(order.total), stripePaymentLink: order.payment_link ?? null },
      cart: cart ? { id: cart.id } : { id: null },
    });
  });

/**
 * Stripe secrets to pay an order: the shopper's own, the one the payment
 * link's token opens, or — for a legacy link with no ?t= — one that still
 * owes money, from its id alone. The API answers 404 otherwise.
 * Answers `{ paymentIntentClientSecret, customerSessionClientSecret }`.
 */
export const getStripeIntents = (c: ApiClient, p: Params) =>
  read("getStripeIntents", async () => {
    const access = orderAccessHeaders(c, p);
    const r = await withHeaders<Json>(c, "POST", "/payments/stripe/intents", { order_id: p.id }, { "Idempotency-Key": idempotencyKey(), ...access });
    if (r.error) return failed(r.error);
    return done({ paymentIntentClientSecret: r.data.payment_intent_client_secret, customerSessionClientSecret: r.data.customer_session_client_secret });
  });

/**
 * Records a Stripe payment after the redirect. The paid order and the emptied
 * cart come in `included`; stripe.redirect needs the order's id to send the
 * shopper to its status page. Answers `{ payment, salesOrder, cart }`.
 */
export const addStripePayment = (c: ApiClient, p: Params) =>
  write("addStripePayment", async () => {
    const r = await withHeaders<Json>(c, "POST", "/payments/stripe", { payment_intent_client_secret: p.paymentIntentClientSecret }, { "Idempotency-Key": idempotencyKey() }, true);
    if (r.error) return failed(r.error);
    const order = r.data?.included?.order;
    const cart = r.data?.included?.cart;
    return done({
      payment: toPayment(r.data?.data),
      salesOrder: order ? toOrder(order) : null,
      cart: cart ? { id: cart.id, totalItems: cart.total_items } : null,
    });
  });

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

/** One page of the shopper's orders: a `List`. */
export const getMyOrders = (c: ApiClient, p: Params = {}) =>
  read("getMyOrders", async () => {
    if (!hasRest(c)) return signedOut();
    const numbers: Json[] = p.numbers || [];
    const r = await fetchList(c, "/me/orders", {
      q: p.searchText || undefined,
      number: numbers.length === 1 ? numbers[0] : undefined,
      "page[size]": pageSize(p.first),
      "page[after]": p.after || undefined,
    });
    if (r.error) return failed(r.error);
    return done(toList(r.body, toOrder));
  });

/**
 * One of the shopper's orders, by one id or one number; with neither, their
 * orders matching `searchText`. Answers an array of orders (empty when none match).
 */
export const getMyOrder = (c: ApiClient, p: Params = {}) =>
  read("getMyOrder", async () => {
    if (!hasRest(c)) return signedOut();
    const ids: Json[] = p.ids || [];
    const numbers: Json[] = p.numbers || [];
    let order: RestResult<Json> | null = null;
    // The order page shows the payment link, which REST builds only on request.
    if (ids.length === 1) order = await asShopper<Json>(c, "GET", `/me/orders/${encodeURIComponent(ids[0])}`, { query: { include: "payment_link" } });
    else if (numbers.length === 1) order = await asShopper<Json>(c, "GET", `/me/orders/by-number/${encodeURIComponent(numbers[0])}`, { query: { include: "payment_link" } });
    if (!order) {
      const r = await fetchList(c, "/me/orders", { q: p.searchText || undefined, "page[size]": pageSize(p.first) });
      if (r.error) return failed(r.error);
      return done((r.body.data || []).map(toOrder));
    }
    if (order.error && order.error.code !== "not_found") return failed(order.error);
    return done(order.error ? [] : [toOrder(order.data)]);
  });

/**
 * One order by id. Signed in: the shopper's own order, in full. Otherwise the
 * payment link's access token opens the full order; a legacy link with no ?t=
 * opens it from its id alone, but only while it still owes money and only as
 * the API's reduced payable summary (no customer, no addresses, no line items,
 * no payments, no payment link). Once the balance is settled the id answers
 * 404.
 */
export const getSalesOrder = (c: ApiClient, p: Params) =>
  read("getSalesOrder", async () => {
    if (hasRest(c)) {
      const r = await asShopper<Json>(c, "GET", `/me/orders/${encodeURIComponent(p.id)}`, { query: { include: "payment_link" } });
      if (!r.error) return done(toOrder(r.data));
      if (r.error.code !== "not_found") return failed(r.error);
    }
    // One call covers both: the API tries the token, then the id, itself.
    // payment_link is asked for only when a token is held — the reduced
    // summary never carries one, and building one is not free on the API.
    const access = orderAccessHeaders(c, p);
    const r = await restRequest<Json>("GET", `/orders/${encodeURIComponent(p.id)}`, {
      headers: access,
      query: access["X-Order-Access-Token"] ? { include: "payment_link" } : undefined,
    });
    if (!r.error) return done(toOrder(r.data));
    if (r.error.code !== "not_found") return failed(r.error);
    return failed({ code: "not_found", message: "Order not found.", status: 404 });
  });
