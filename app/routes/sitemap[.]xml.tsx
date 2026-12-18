// SEO: /sitemap.xml lets Google (and other crawlers) discover every product
// URL on the site without having to crawl every page manually. Submitted to
// Google Search Console after deploy. Referenced from robots.txt so any
// crawler that respects robots can find it automatically.
//
// Why server-rendered (not static): the product list changes constantly, so
// we re-fetch live variants from the API on every sitemap request (1-hour
// CDN cache to limit load). The page cap sits at Google's 50k-per-sitemap
// limit; move to a sitemap index before the catalog reaches it.

import type { Route } from "./+types/sitemap[.]xml";
import { restRequest, type RestResult } from "~/lib/rest/client.server";
import { buildProductPath } from "~/lib/slug";

// REST GET /variants, called directly: the list calls in ~/lib/rest/api.server
// ask for at most 20 a page, while the REST API allows 100.
const PAGE_SIZE = 100;
// Only guards against a cursor loop; 500 × 100 = Google's 50k URL limit.
const MAX_PAGES = 500;

interface PageCursor {
  has_more?: boolean;
  next?: string | null;
}

interface VariantsPage {
  data?: Array<{ id?: string; options?: (string | null | undefined)[]; product?: { title?: string } | null }>;
  meta?: { page?: PageCursor };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const origin = url.origin;

  // lastmod: tells crawlers what changed since last visit so they can skip
  // already-indexed pages (saves crawl budget — Google has finite crawl rate
  // per domain). priority: signals which URLs matter most relative to each
  // other; home=1.0 > catalog=0.9 > PDP=0.8.
  const today = new Date().toISOString().slice(0, 10);

  const urls: { loc: string; lastmod: string; changefreq: string; priority: string }[] = [
    { loc: `${origin}/`, lastmod: today, changefreq: "daily", priority: "1.0" },
    { loc: `${origin}/products`, lastmod: today, changefreq: "daily", priority: "0.9" },
  ];

  let after: string | undefined = undefined;
  let page = 0;
  for (; page < MAX_PAGES; page++) {
    const result: RestResult<VariantsPage> = await restRequest<VariantsPage>("GET", "/variants", {
      query: { sort: "-best_match", "page[size]": PAGE_SIZE, "page[after]": after },
      raw: true,
    });

    if (result.error) break;

    for (const variant of result.data?.data || []) {
      if (!variant?.id) continue;
      urls.push({
        loc: `${origin}${buildProductPath(variant.id, variant?.product?.title, variant?.options)}`,
        lastmod: today,
        changefreq: "weekly",
        priority: "0.8",
      });
    }

    const pageMeta: PageCursor | undefined = result.data?.meta?.page;
    if (!pageMeta?.has_more || !pageMeta?.next) break;
    after = pageMeta.next;
  }
  if (page === MAX_PAGES) console.warn(`[sitemap] stopped at ${MAX_PAGES} pages (${MAX_PAGES * PAGE_SIZE} products); move to a sitemap index`);

  const body =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls
      .map(
        (u) =>
          `  <url><loc>${escapeXml(u.loc)}</loc><lastmod>${u.lastmod}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`,
      )
      .join("\n") +
    `\n</urlset>\n`;

  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
