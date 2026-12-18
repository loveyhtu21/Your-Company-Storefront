// SEO: product URLs embed a keyword-rich slug so search engines can read the
// product's identity from the URL path itself (Google weights URL keywords).
// The UUID still serves as the lookup key — slug is decorative until backend
// adds a unique `slug` column (Phase 1 of UUID removal).

const DIACRITICS = /[̀-ͯ]/g;

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(DIACRITICS, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function buildProductPath(
  id: string,
  title: string | null | undefined,
  options?: (string | null | undefined)[],
  search?: string,
): string {
  const parts = [title || "", ...(options || []).filter(Boolean)].filter(Boolean).join(" ");
  const slug = slugify(parts) || "product";
  return `/products/${slug}/${id}${search || ""}`;
}
