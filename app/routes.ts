import { type RouteConfig, index, route, layout } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("products", "routes/products.tsx"),
  route("products/:slug/:id", "routes/products.$slug.$id.tsx"),
  route("login", "routes/login.tsx"),
  route("verify/:email", "routes/verify.$email.tsx"),
  route("signup", "routes/signup.tsx"),
  route("cart", "routes/cart.tsx"),
  route("checkout", "routes/checkout.tsx"),
  route("checkout/success", "routes/checkout.success.tsx"),
  route("orders", "routes/orders.tsx", [
    route(":id/status", "routes/orders.$id.status.tsx"),
  ]),
  route("orders/:number", "routes/orders.$number._layout.tsx", [
    index("routes/orders.$number._layout/index.tsx"),
    route("checkout", "routes/orders.$number._layout/checkout.tsx"),
  ]),
  // The old storefront's order path, kept so order emails and SMS receipts
  // already sent (they carry it) open this app's order page instead of a 404.
  route("tabs/order/detail/:id", "routes/tabs.order.detail.$id.tsx"),
  route("profile", "routes/profile.tsx"),
  route("stripe/redirect", "routes/stripe.redirect.tsx"),
  // Payment failed page
  route("payment-failed", "routes/payment-failed.tsx"),
  // SEO routes
  route("sitemap.xml", "routes/sitemap[.]xml.tsx"),
  route("robots.txt", "routes/robots[.]txt.tsx"),
  route("manifest.webmanifest", "routes/manifest[.]webmanifest.tsx"),
  // Apple Pay domain verification: Apple checks the TOP-LEVEL page's domain, so every
  // storefront host must serve North's association file before North can register it.
  route(
    ".well-known/apple-developer-merchantid-domain-association",
    "routes/[.]well-known.apple-developer-merchantid-domain-association.tsx",
  ),
  // API routes
  route("api/products", "routes/api.products.tsx"),
  route("api/product-types", "routes/api.product-types.tsx"),
  route("api/makes", "routes/api.makes.tsx"),
  route("api/models", "routes/api.models.tsx"),
  route("api/cart", "routes/api.cart.tsx"),
  route("api/cart/sync", "routes/api.cart.sync.tsx"),
  route("api/logout", "routes/api.logout.tsx"),
  route("api/checkout", "routes/api.checkout.tsx"),
  route("api/payment-methods", "routes/api.payment-methods.tsx"),
  route("api/account/switch", "routes/api.account.switch.tsx"),
] satisfies RouteConfig;
