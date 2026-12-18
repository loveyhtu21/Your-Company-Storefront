import { brand } from "~/brand.config";
import { getBrandLogoUrl, getBrandPrimaryColor } from "~/lib/brand";

// The manifest is fully local: name, logo, and theme color all come from
// app/brand.config.ts, so no API call is needed.
export async function loader() {
  const name = brand.name.trim() || "Storefront";
  const logoUrl = getBrandLogoUrl();
  const themeColor = getBrandPrimaryColor() || "#000000";

  const manifest: Record<string, unknown> = {
    name,
    short_name: name.length > 12 ? name.slice(0, 12) : name,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: themeColor,
  };

  if (logoUrl) {
    const iconType = logoUrl.endsWith(".svg") ? "image/svg+xml" : "image/png";
    manifest.icons = logoUrl.endsWith(".svg")
      ? [
          { src: logoUrl, sizes: "any", type: iconType, purpose: "any" },
          { src: logoUrl, sizes: "any", type: iconType, purpose: "maskable" },
        ]
      : [
          { src: logoUrl, sizes: "192x192", type: iconType, purpose: "any" },
          { src: logoUrl, sizes: "512x512", type: iconType, purpose: "any" },
          { src: logoUrl, sizes: "192x192", type: iconType, purpose: "maskable" },
        ];
  }

  return new Response(JSON.stringify(manifest), {
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
