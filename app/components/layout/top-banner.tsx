import { useRouteLoaderData } from "react-router";
import type { loader as rootLoader } from "~/root";

/**
 * Top announcement bar displayed above the header on all pages.
 * The text is `topBanner` in app/brand.config.ts, shipped to the page by the
 * root loader. It is rendered as plain text, never as HTML, so whatever a
 * store types there shows exactly as written. null or empty hides the bar.
 */
export function TopBanner() {
  const rootData = useRouteLoaderData<typeof rootLoader>("root");
  const text = rootData?.topBanner;

  if (!text) return null;

  return (
    <div className="bg-foreground text-background px-4 py-2 text-center text-xs sm:text-sm">
      {text}
    </div>
  );
}
