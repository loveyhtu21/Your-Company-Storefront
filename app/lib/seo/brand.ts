// SEO + white-label: route meta() functions need the storefront's brand name
// to produce dynamic page titles like "Cart | <Brand>" instead of hardcoded
// "Cart | Skutally Storefront". The brand name comes from app/brand.config.ts
// (resolved in root.tsx loader) and propagates here via matches[].

export function getBrandName(matches: any[] | undefined): string {
  const rootMatch = matches?.find((m: any) => m?.id === "root");
  const name = rootMatch?.data?.brandConfig?.name;
  return typeof name === "string" && name.trim() ? name.trim() : "Storefront";
}
