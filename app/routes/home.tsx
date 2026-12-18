export { default, loader } from "./products";
import { getBrandName } from "~/lib/seo/brand";

export function meta({ matches }: { matches: any[] }) {
  const brand = getBrandName(matches);
  const title = `${brand} — Auto parts, ordered fast`;
  const description = `${brand} is a B2B auto parts storefront. Browse the catalog by make, model, and year. Pickup or ship to your address.`;
  return [
    { title },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: "/" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: brand },
    { name: "twitter:card", content: "summary" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}
