// SEO: /robots.txt is the first file crawlers fetch. It (1) blocks them
// from wasting time on private/transactional pages that have no SEO value
// (cart, checkout, login, profile, orders) and (2) advertises the sitemap
// so they can discover all product URLs without needing to crawl-follow links.
//
// Note: robots.txt only stops *fetching*. It does NOT stop *indexing* — a
// page can still appear in search results via inbound links alone. That's
// why we ALSO emit <meta name="robots" content="noindex,nofollow"> on those
// same private routes (belt + suspenders).

import type { Route } from "./+types/robots[.]txt";

export async function loader({ request }: Route.LoaderArgs) {
  const origin = new URL(request.url).origin;

  const body = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /api/",
    "Disallow: /cart",
    "Disallow: /checkout",
    "Disallow: /checkout/",
    "Disallow: /profile",
    "Disallow: /orders",
    "Disallow: /orders/",
    "Disallow: /verify/",
    "Disallow: /stripe/",
    "Disallow: /payment-failed",
    "Disallow: /login",
    "Disallow: /signup",
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    "",
  ].join("\n");

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
