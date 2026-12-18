# Changelog

Every released version of this template, newest first. Pull a release into
your store with `pnpm sync`; see the README's "Updating your storefront".

## v1.1.0

- A product's option prints wherever a line is listed: the cart, both
  checkout screens and the order details. Two variants of one product, a 13"
  and a 15" of the same laptop, are no longer two identical rows at different
  prices on the last screen before paying.
- A line's unit price sits beside its quantity (`Qty: 3 × $227.77`) instead of
  on a line of its own, and only above a quantity of one, where it would
  otherwise repeat the line total.
- The order details list its lines the way the checkout summary does: a
  hairline between lines rather than a box around each.
- A name or label too long for its place shows the whole of itself on hover —
  on the product list, the order details, the account menu, and anywhere else
  text has to be cut short.
- An address reads the same way everywhere, and a blank or comma-ended part no
  longer leaves a stray comma on screen ("1200 NW 6 AVENUE,, Miami").
- A pickup address has the full width of its row to print in; the row no
  longer holds space for an edit button that pickup never shows.
- An order's address is spaced as one block rather than as three separate
  rows, and the order total is presented the same way on the order details as
  it is on checkout.

## v1.0.0

- First release: full storefront (catalog, product pages, cart, checkout,
  orders, accounts), `pnpm quickstart` guided setup, `pnpm sync` updates,
  one-file branding in `app/brand.config.ts`.
- Page side spacing is the same on every page and every screen: tight on
  phones and tablets, then centred and even on desktop and large monitors.
  No page scrolls sideways at any width.
- The first click on the product list opens the product. A loading overlay
  used to cover the grid for a moment after the page settled and swallow it.
- Branded stores keep their controls readable: the shipping-method and
  address chips, the profile buttons and the account avatar never mix a
  branded background with an unbranded foreground, whatever accent colour
  a store picks.
- Clearing the search box and pressing Enter clears the search, instead of
  re-running the previous one.
- Choosing a variant on a product page updates the address bar, so a
  reload, bookmark or shared link opens the variant that was chosen.
- Product details read as one list rather than boxes inside boxes.
- Cart rows keep their quantity, total and remove controls in the same place
  whatever else the row shows, with remove beside the controls it applies to.
- A product's option is only printed when it says something the SKU does not,
  so a catalog that stores the SKU as an option no longer prints it twice.
- Pickup shows its address once, even when the location is named after the
  street it sits on.
- Tooltips appear above the page instead of behind it.
- The North hosted card form sizes itself from the height North reports,
  so no configuration can clip the postal-code input.
