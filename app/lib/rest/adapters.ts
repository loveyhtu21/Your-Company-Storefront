// Turns Storefront REST API responses into the shapes the screens read
// (camelCase, plain arrays, numbers for money), so components, branding and
// stores do not depend on the API's wire format. A paged list is
// `{ items, totalCount, hasMore, nextCursor }` (see `toList`).

import { general } from "~/general.config";
import type { RestAddress, RestContact, RestCustomer, RestMe, RestMoney, RestStorefront } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the screens' data is untyped across the storefront
type Json = any;

const money = (value: RestMoney | null | undefined): number | null =>
  value ? Number.parseFloat(value.amount) : null;

/** Money in cents, 0 when absent. */
const cents = (value: RestMoney | null | undefined): number => Math.round((money(value) || 0) * 100);

export function toAddress(a: RestAddress) {
  return {
    id: a.id,
    name: a.name,
    firstName: a.first_name,
    lastName: a.last_name,
    company: a.company,
    address1: a.address1,
    address2: a.address2,
    city: a.city,
    state: a.state,
    zipCode: a.zip_code,
    countryCode: a.country_code,
    phone: a.phone,
    latitude: a.latitude,
    longitude: a.longitude,
    isPrimary: a.is_primary,
  };
}

export function toContact(c: RestContact): Json {
  return {
    id: c.id,
    email: c.email,
    contactable: c.company ? { businessName: c.company.business_name } : null,
    customer: c.customer ? toCustomer(c.customer) : null,
  };
}

export function toCustomer(c: RestCustomer): Json {
  return {
    id: c.id,
    email: c.email,
    firstName: c.first_name,
    lastName: c.last_name,
    phoneNumber: c.phone_number,
    businessName: c.business_name,
    availableCredit: money(c.available_credit),
    creditTerms: c.credit_terms
      ? { id: c.credit_terms.id, limit: money(c.credit_terms.limit), term: c.credit_terms.term, onHold: c.credit_terms.on_hold }
      : null,
    companyContacts: c.company_contacts.map(toContact),
    addresses: c.addresses.map(toAddress),
    customerPaymentMethods: c.payment_methods.map(toPaymentMethod),
  };
}

/** GET /me → the signed-in shopper: their customer and, when acting for a company, the contact. */
export function toMe(me: RestMe) {
  return {
    customer: toCustomer(me.customer),
    contact: me.contact ? toContact(me.contact) : null,
  };
}

/** GET /storefront → the store's payment wiring and pick-up locations. */
export function toAccount(store: RestStorefront) {
  // The API serves no branding on GET /storefront: the storefront's look comes
  // from the local brand config (app/brand.config.ts), so only the payment
  // wiring and the locations are mapped here. shippingEnabled comes from the
  // general config (app/general.config.ts): each storefront decides its own
  // shipping offer.
  return {
    stripeConnectedAccountId: store.stripe_connected_account_id,
    stripePublishableKey: store.stripe_publishable_key,
    northPaymentMethodId: store.north_payment_method_id,
    storefrontPaymentProvider: store.payment_provider,
    shippingEnabled: general.shippingEnabled,
    locations: store.locations.map((l) => ({
      id: l.id,
      name: l.name,
      address: l.address ? toAddress(l.address) : null,
    })),
  };
}

/** The `user` the session cookie keeps, from a REST customer. */
export function toSessionUser(c: RestCustomer) {
  return {
    id: c.id,
    email: c.email || "",
    firstName: c.first_name || undefined,
    lastName: c.last_name || undefined,
    businessName: c.business_name || undefined,
  };
}

// ---------------------------------------------------------------------------
// Catalog, cart, orders and payments
// ---------------------------------------------------------------------------

/** One page of a list. `nextCursor` asks for the page after this one. */
export interface List<T = Json> {
  items: T[];
  totalCount: number | null;
  hasMore: boolean;
  nextCursor: string | null;
}

/** A list with nothing in it. */
export const emptyList = (): List => ({ items: [], totalCount: 0, hasMore: false, nextCursor: null });

/** A REST list body (`data` + `meta.page`) as a `List`. */
export function toList<T>(body: Json, item: (x: Json) => T): List<T> {
  const page = body?.meta?.page || {};
  return {
    items: (body?.data || []).map(item),
    totalCount: page.total_count ?? null,
    hasMore: !!page.has_more,
    nextCursor: page.next ?? null,
  };
}

export const toNamed = (x: Json) => ({ id: x.id, name: x.name });

function toPhoto(p: Json) {
  return p ? { id: p.id, url: p.url, thumbUrl: p.thumb_url } : null;
}

export function toVariant(v: Json) {
  return {
    id: v.id,
    sku: v.sku,
    options: v.options,
    price: money(v.price),
    basePrice: money(v.base_price),
    defaultPrice: money(v.default_price),
    eventInformation: v.event
      ? { amount: v.event.amount, discountType: v.event.discount_type, event: { name: v.event.name, finishAt: v.event.finish_at } }
      : null,
    inventoryAvailable: v.inventory_available,
    availability: v.availability,
    canBeShipped: v.can_be_shipped,
    mainPhoto: toPhoto(v.main_photo),
    photos: v.photos ? v.photos.map(toPhoto) : undefined,
    product: v.product ? { id: v.product.id, title: v.product.title } : null,
    locationVariants: (v.location_variants || []).map((lv: Json) => ({
      location: lv.location,
      price: money(lv.price),
      defaultPrice: money(lv.default_price),
      inventoryAvailable: lv.inventory_available,
      availability: lv.availability,
    })),
  };
}

export function toProduct(p: Json) {
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    productType: p.product_type
      ? { id: p.product_type.id, name: p.product_type.name, productType: p.product_type.parent || null }
      : null,
    compatibilities: p.compatibilities || [],
    variants: (p.variants || []).map((v: Json) => ({
      ...toVariant(v),
      product: { id: p.id, title: p.title, description: p.description },
    })),
    relatedProducts: (p.related_products || []).map((r: Json) => ({
      id: r.product.id,
      title: r.product.title,
      variant: r.variant ? toVariant(r.variant) : null,
    })),
  };
}


export function toCartItem(i: Json, cart: Json) {
  return {
    id: i.id,
    locationId: i.location_id ?? cart?.location?.id ?? null,
    quantity: i.quantity,
    unitPrice: money(i.unit_price),
    unitPriceCents: cents(i.unit_price),
    totalPrice: money(i.total_price),
    totalPriceCents: cents(i.total_price),
    variant: toVariant(i.variant),
  };
}

export function toCart(c: Json) {
  const items = (c.line_items || []).map((i: Json) => toCartItem(i, c));
  return {
    id: c.id,
    totalItems: c.total_items,
    subtotal: money(c.subtotal),
    subtotalCents: cents(c.subtotal),
    location: c.location,
    destinationType: c.destination_type,
    destinationAddress: c.destination_address ? toAddress(c.destination_address) : null,
    lineItems: items,
  };
}

function toPaymentTerm(t: Json) {
  return t ? { id: t.id, titleI18n: t.title, statusI18n: t.status } : null;
}

export function toOrder(o: Json) {
  const items = (o.line_items || []).map((i: Json) => ({
    id: i.id,
    sku: i.sku,
    description: i.description,
    quantity: i.quantity,
    unitPrice: money(i.unit_price),
    totalPrice: money(i.total_price),
    variant: i.variant ? toVariant(i.variant) : null,
  }));
  return {
    id: o.id,
    number: o.number,
    formattedNumber: o.formatted_number,
    createdAt: o.created_at,
    isDraft: o.is_draft,
    draftStatus: o.draft_status,
    cancelled: o.cancelled,
    status: o.status,
    financialStatus: o.financial_status,
    fulfillmentStatus: o.fulfillment_status,
    destinationType: o.destination_type,
    shippingDescription: o.shipping_description,
    taxesIncluded: o.taxes_included,
    subtotal: money(o.subtotal),
    totalLineItems: money(o.total_line_items),
    totalShipping: money(o.total_shipping),
    totalTax: money(o.total_tax),
    total: money(o.total),
    totalPayments: money(o.total_payments),
    balanceDue: money(o.balance_due),
    stripePaymentLink: o.payment_link ?? null,
    paymentTerm: toPaymentTerm(o.payment_term),
    customer: o.customer
      ? {
          id: o.customer.id,
          email: o.customer.email,
          businessName: o.customer.business_name,
          firstName: o.customer.first_name,
          lastName: o.customer.last_name,
          availableCredit: money(o.customer.available_credit),
          creditTerms: o.customer.credit_terms
            ? { id: o.customer.credit_terms.id, limit: money(o.customer.credit_terms.limit), onHold: o.customer.credit_terms.on_hold, term: o.customer.credit_terms.term }
            : null,
        }
      : null,
    location: o.location
      ? {
          id: o.location.id,
          name: o.location.name,
          address: o.location.address ? toAddress(o.location.address) : null,
        }
      : null,
    billingAddress: o.billing_address ? toAddress(o.billing_address) : null,
    destinationAddress: o.destination_address
      ? o.destination_address.type
        ? toAddress(o.destination_address)
        : { name: o.destination_address.name, address1: o.destination_address.address1, city: o.destination_address.city }
      : null,
    lineItems: items,
    payments: (o.payments || []).map((p: Json) => ({ id: p.id, state: p.state })),
  };
}

export function toPayment(p: Json) {
  return p ? { id: p.id, state: p.state } : null;
}

export function toPaymentMethod(m: Json) {
  return {
    id: m.id,
    name: m.name,
    label: m.label,
    last4: m.last_4,
    accttype: m.account_type,
    paymentMethodType: m.payment_method_type,
  };
}

export const toMoney = money;
