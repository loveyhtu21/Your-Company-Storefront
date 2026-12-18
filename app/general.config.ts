// ============================================
// General Configuration
// ============================================
//
// How this storefront trades, as opposed to how it looks (that is
// app/brand.config.ts). The API serves none of these: each storefront states
// its own offer here.
//
// One copy of this code serves ONE store, because these values are committed.
// A second store is a second repository or branch with its own values here.

export interface GeneralDefinition {
  /** Whether this storefront offers shipping at checkout. With it off, every
   * order is pick-up. The per-cart check (can these particular items ship)
   * still comes from GET /checkout/options. */
  shippingEnabled: boolean;
}

export const general: GeneralDefinition = {
  shippingEnabled: true,
};
