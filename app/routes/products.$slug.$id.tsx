import { Link, redirect, useLoaderData, useLocation, useNavigate } from "react-router";
import type { Route } from "./+types/products.$slug.$id";
import { MainLayout } from "~/components/layout";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Separator } from "~/components/ui/separator";
import { SearchableSelect } from "~/components/ui/searchable-select";
import {
  ShoppingCart,
  Package,
  Minus,
  Plus,
  ArrowLeft,
  ArrowUUpLeft,
  Truck,
  MapPin,
  Check,
  ChatCircle,
  SpinnerGap,
} from "@phosphor-icons/react";
import { makeAbsoluteUrl } from "~/lib/url.server";
import { getBrandLogoUrl, getBrandStoreName } from "~/lib/brand";
import { useState, useMemo, useEffect, useCallback } from "react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { useCartActions } from "~/lib/hooks";
import { useCartStore } from "~/lib/stores";
import { useIntercom } from "~/components/intercom";
import { ProductCard } from "~/components/features";
import { buildProductPath, slugify } from "~/lib/slug";
import { getBrandName } from "~/lib/seo/brand";
import { createApiClient, getAccount, getVariant } from "~/lib/rest/api.server";

// SEO entry point for the product detail page (PDP). Emits everything Google
// + social platforms need to render rich search results and previews:
//   - <title>, <meta description>          : SERP snippet
//   - <link rel="canonical">                : consolidates duplicate URLs
//     (?location=…, slug variants) onto one indexable version
//   - og:* + twitter:*                      : LinkedIn/X/Facebook share cards
//   - Product JSON-LD                       : enables price/stock/rating in
//                                             Google SERPs (rich results)
//   - BreadcrumbList JSON-LD                : navigational breadcrumbs in SERP
export function meta({ data, matches }: Route.MetaArgs) {
  const brand = getBrandName(matches);
  const title = data?.seo?.title || "Product";
  const description = data?.seo?.description || `View details for ${title}`;
  const canonicalUrl = data?.seo?.canonicalUrl;
  const productJsonLd = data?.seo?.productJsonLd;
  const breadcrumbJsonLd = data?.seo?.breadcrumbJsonLd;
  const imageUrl = data?.seo?.imageUrl;

  const tags: any[] = [
    { title: `${title} | ${brand}` },
    { name: "description", content: description },
  ];

  if (canonicalUrl) {
    tags.push({ tagName: "link", rel: "canonical", href: canonicalUrl });
    tags.push({ property: "og:url", content: canonicalUrl });
  }
  tags.push({ property: "og:title", content: title });
  tags.push({ property: "og:description", content: description });
  tags.push({ property: "og:type", content: "product" });
  tags.push({ property: "og:site_name", content: brand });
  if (imageUrl) {
    // og:image:width/height let Facebook/LinkedIn/Slack render the preview
    // card instantly without having to fetch the image first to measure it.
    tags.push({ property: "og:image", content: imageUrl });
    tags.push({ property: "og:image:alt", content: title });
    tags.push({ property: "og:image:width", content: "800" });
    tags.push({ property: "og:image:height", content: "800" });
  }

  // summary_large_image gives Twitter/X a hero-style card with a big image;
  // fall back to plain summary when we have no product photo.
  tags.push({ name: "twitter:card", content: imageUrl ? "summary_large_image" : "summary" });
  tags.push({ name: "twitter:title", content: title });
  tags.push({ name: "twitter:description", content: description });
  if (imageUrl) {
    tags.push({ name: "twitter:image", content: imageUrl });
    tags.push({ name: "twitter:image:alt", content: title });
  }

  if (productJsonLd) {
    tags.push({ "script:ld+json": productJsonLd });
  }
  if (breadcrumbJsonLd) {
    tags.push({ "script:ld+json": breadcrumbJsonLd });
  }

  return tags;
}

function stripHtmlToDescription(html: string, maxLength = 160): string {
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 1).replace(/\s+\S*$/, "") + "…";
}

function availabilityToSchema(status: string | null | undefined, inventoryAvailable: number): string {
  if (status === "out_of_stock" || inventoryAvailable <= 0) return "https://schema.org/OutOfStock";
  if (status === "low_stock") return "https://schema.org/LimitedAvailability";
  return "https://schema.org/InStock";
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const locationId = url.searchParams.get("location") || undefined;

  const client = await createApiClient(request, { anonymous: true });

  const [accountResult, productResult] = await Promise.all([
    getAccount(client),
    getVariant(client, {
      id: params.id,
      locationId,
    }),
  ]);

  if (accountResult.error || productResult.error) {
    console.error("Error fetching product:", accountResult.error || productResult.error);
    throw new Response("Product not found", { status: 404 });
  }

  const account = accountResult.data;
  const variantData = productResult.data;

  const mapVariantForUi = (variant: any) => {
    const normalizedMainPhoto = variant.mainPhoto
      ? {
        ...variant.mainPhoto,
        url: makeAbsoluteUrl(variant.mainPhoto.url),
        thumbUrl: makeAbsoluteUrl(variant.mainPhoto.thumbUrl),
      }
      : null;

    const normalizedPhotos = (
      (variant.photos || []).filter(Boolean)
    ).map((photo: any) => ({
      ...photo,
      url: makeAbsoluteUrl(photo.url),
      thumbUrl: makeAbsoluteUrl(photo.thumbUrl),
    }));

    const photos = [normalizedMainPhoto, ...normalizedPhotos]
      .filter(Boolean)
      .filter((photo: any, index: number, all: any[]) => {
        const key = photo.id || photo.url || photo.thumbUrl;
        return (
          !!key &&
          all.findIndex((p: any) => (p.id || p.url || p.thumbUrl) === key) === index
        );
      });

    return {
      ...variant,
      // Use basePrice (customer price excluding events) for discount comparison
      defaultPrice:
        variant.basePrice ??
        variant.locationVariants?.[0]?.defaultPrice ??
        null,
      eventName: variant.eventInformation?.event?.name ?? null,
      eventFinishAt: variant.eventInformation?.event?.finishAt ?? null,
      eventAmount: variant.eventInformation?.amount ?? null,
      eventDiscountType: variant.eventInformation?.discountType ?? null,
      // Fall back to first available photo when mainPhoto is missing.
      mainPhoto: normalizedMainPhoto || photos[0] || null,
      photos,
    };
  };

  // Product variants for the variant selector
  const variants = (
    variantData?.product?.variants || []
  ).map(mapVariantForUi);

  const product = variants.find((v: any) => v.id === params.id) || variants[0];

  // SEO: canonical 301 redirect. If a user (or a stale link) hits this PDP
  // with a slug that doesn't match the product's current title, redirect to
  // the canonical slug. This consolidates link equity onto one URL and
  // prevents duplicate-content penalties from Google indexing multiple URLs
  // (e.g. brake-pad-honda vs brake-pad-honda-civic) for the same product.
  if (product) {
    const canonicalSlug = slugify(
      [product?.product?.title || "", ...(product?.options || []).filter(Boolean)].join(" ")
    ) || "product";
    if (params.slug !== canonicalSlug) {
      throw redirect(buildProductPath(params.id, product?.product?.title, product?.options, url.search), 301);
    }
  }

  const productDescription = variantData?.product?.description?.trim() || "";
  const productTypeLabel = [
    variantData?.product?.productType?.productType?.name,
    variantData?.product?.productType?.name,
  ]
    .filter(Boolean)
    .join(" / ");
  const compatibilityRows = (
    variantData?.product?.compatibilities || []
  )
    .filter(Boolean)
    .map((compatibility: any) => {
      const makeName =
        typeof compatibility?.make?.name === "string"
          ? compatibility.make.name.trim()
          : "";
      const description =
        typeof compatibility?.description === "string"
          ? compatibility.description.trim()
          : "";
      const modelName =
        typeof compatibility?.model?.name === "string"
          ? compatibility.model.name.trim()
          : "";
      const years = Array.isArray(compatibility?.years)
        ? compatibility.years.filter(Boolean).join(", ")
        : "";
      const detailText =
        description || [modelName, years].filter(Boolean).join(", ").trim();

      return {
        make: makeName || "Not specified",
        details: detailText || "Not specified",
      };
    })
    .filter((row: any) => row.make !== "Not specified" || row.details !== "Not specified")
    .filter(
      (row: any, index: number, all: any[]) =>
        all.findIndex((v) => v.make === row.make && v.details === row.details) === index
    );

  // Related products from backend product relations (first variant of each related product)
  const relatedProducts = (
    variantData?.product?.relatedProducts || []
  )
    .map((related: any) => related?.variant)
    .filter(Boolean)
    .map(mapVariantForUi)
    .filter((relatedVariant: any) =>
      relatedVariant?.id &&
      !variants.some((variant: any) => variant.id === relatedVariant.id)
    )
    .filter(
      (relatedVariant: any, index: number, all: any[]) =>
        all.findIndex((item: any) => item.id === relatedVariant.id) === index
    )
    .slice(0, 4);

  // SEO payload computation: everything below feeds meta() above. We compute
  // it server-side in the loader (not in meta()) so the values are part of
  // the SSR'd HTML — Google reads HTML, not client-rendered React state.
  const seoTitle = (() => {
    const baseTitle = product?.product?.title?.trim() || "Product";
    const optionLabels = (product?.options || []).filter(Boolean);
    return optionLabels.length > 0 ? `${baseTitle} - ${optionLabels.join(" / ")}` : baseTitle;
  })();
  // Description: strip HTML + truncate to 160 chars (Google's SERP snippet
  // length cap) so the meta description renders cleanly in search results.
  const seoDescription = productDescription
    ? stripHtmlToDescription(productDescription)
    : `${seoTitle} — SKU ${product?.sku || "N/A"}. Available at Skutally.`;
  // Canonical URL is the slug+UUID form WITHOUT query params — this is what
  // Google indexes as the "real" URL for this product.
  const canonicalUrl = `${url.origin}${buildProductPath(params.id, product?.product?.title, product?.options)}`;
  const seoImageUrl = product?.mainPhoto?.url || product?.mainPhoto?.thumbUrl || null;

  // AggregateOffer kicks in when the product has multiple variants at
  // different prices (e.g. SKU-A=$49, SKU-B=$59). Google renders a price
  // *range* in SERPs instead of a single price — more accurate, higher CTR.
  const variantPrices = variants
    .map((v: any) => Number(v?.price))
    .filter((p: number) => Number.isFinite(p) && p > 0);
  const lowPrice = variantPrices.length > 0 ? Math.min(...variantPrices) : null;
  const highPrice = variantPrices.length > 0 ? Math.max(...variantPrices) : null;
  const hasPriceSpread = lowPrice !== null && highPrice !== null && highPrice > lowPrice;

  const productJsonLd = product
    ? {
        "@context": "https://schema.org/",
        "@type": "Product",
        name: seoTitle,
        sku: product?.sku || undefined,
        description: seoDescription,
        image: seoImageUrl ? [seoImageUrl] : undefined,
        brand: { "@type": "Brand", name: getBrandStoreName() },
        offers: hasPriceSpread
          ? {
              "@type": "AggregateOffer",
              priceCurrency: "USD",
              lowPrice: lowPrice!.toFixed(2),
              highPrice: highPrice!.toFixed(2),
              offerCount: variants.length,
              availability: availabilityToSchema(product?.availability, product?.inventoryAvailable || 0),
            }
          : {
              "@type": "Offer",
              url: canonicalUrl,
              priceCurrency: "USD",
              price: Number(product?.price ?? 0).toFixed(2),
              availability: availabilityToSchema(product?.availability, product?.inventoryAvailable || 0),
              itemCondition: "https://schema.org/NewCondition",
            },
      }
    : null;

  const breadcrumbJsonLd = product
    ? {
        "@context": "https://schema.org/",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${url.origin}/` },
          { "@type": "ListItem", position: 2, name: "Products", item: `${url.origin}/products` },
          { "@type": "ListItem", position: 3, name: seoTitle, item: canonicalUrl },
        ],
      }
    : null;

  return {
    product,
    variants,
    productDescription,
    productTypeLabel,
    compatibilityRows,
    relatedProducts,
    account: {
      name: getBrandStoreName(),
      logoUrl: getBrandLogoUrl(),
    },
    locations:
      account?.locations || [],
    seo: {
      title: seoTitle,
      description: seoDescription,
      canonicalUrl,
      imageUrl: seoImageUrl,
      productJsonLd,
      breadcrumbJsonLd,
    },
    apiError: undefined,
  };
}

export default function ProductDetail() {
  const {
    product,
    variants,
    productDescription,
    productTypeLabel,
    compatibilityRows,
    relatedProducts,
    locations,
  } = useLoaderData<typeof loader>();
  const location = useLocation();
  const navigate = useNavigate();
  const { show: showIntercom } = useIntercom();

  // Determine navigation source. `location.state` is client-only (null during
  // SSR), so the back control's label is resolved after mount to avoid a
  // hydration mismatch, while the control itself always steps back through
  // history so the list restores its scroll and loaded pages.
  const cameFromPlp = location.state?.from === 'plp';
  const [backControlMounted, setBackControlMounted] = useState(false);
  useEffect(() => setBackControlMounted(true), []);
  const showProductsBack = backControlMounted && cameFromPlp;
  const productsListLink = `/products${location.search || ""}`;
  const [selectedVariantId, setSelectedVariantId] = useState(product?.id);
  const [isCompatibilityOpen, setIsCompatibilityOpen] = useState(false);
  const [isProductTypeOpen, setIsProductTypeOpen] = useState(false);
  const [selectedImageUrl, setSelectedImageUrl] = useState<string | null>(() => {
    const firstPhoto = product?.photos?.[0];
    return (
      firstPhoto?.url ||
      firstPhoto?.thumbUrl ||
      product?.mainPhoto?.url ||
      product?.mainPhoto?.thumbUrl ||
      null
    );
  });
  const { items, addItem, updateItemQuantity, isItemLoading } = useCartActions();
  const { fulfillmentType } = useCartStore();

  const selectedVariant =
    variants.find((v: any) => v.id === selectedVariantId) || product;
  const galleryImages = useMemo(() => {
    const variantPhotos = selectedVariant?.photos || [];
    const normalized = variantPhotos
      .map((photo: any) => ({
        id: photo?.id || photo?.url || photo?.thumbUrl,
        url: photo?.url || photo?.thumbUrl,
        thumbUrl: photo?.thumbUrl || photo?.url,
      }))
      .filter((photo: any) => !!photo.url);

    if (
      normalized.length === 0 &&
      (selectedVariant?.mainPhoto?.url || selectedVariant?.mainPhoto?.thumbUrl)
    ) {
      normalized.push({
        id:
          selectedVariant.mainPhoto.id ||
          selectedVariant.mainPhoto.url ||
          selectedVariant.mainPhoto.thumbUrl,
        url: selectedVariant.mainPhoto.url || selectedVariant.mainPhoto.thumbUrl,
        thumbUrl: selectedVariant.mainPhoto.thumbUrl || selectedVariant.mainPhoto.url,
      });
    }

    return normalized.filter((photo: any, index: number, all: any[]) => {
      const key = photo.id || photo.url || photo.thumbUrl;
      return (
        !!key &&
        all.findIndex((p: any) => (p.id || p.url || p.thumbUrl) === key) === index
      );
    });
  }, [selectedVariant]);
  const mainImageUrl =
    (selectedImageUrl &&
      galleryImages.some((image: any) => image.url === selectedImageUrl) &&
      selectedImageUrl) ||
    galleryImages[0]?.url ||
    null;

  // Scroll to top and reset state when product changes (e.g., clicking related products)
  useEffect(() => {
    window.scrollTo(0, 0);
    setSelectedVariantId(product?.id);
  }, [product?.id]);

  // Reset selected image when changing variants
  useEffect(() => {
    setSelectedImageUrl(galleryImages[0]?.url || null);
  }, [selectedVariantId, galleryImages]);

  // Keep the address bar on the variant actually being shown. Switching
  // variants is a client-side swap, so without this the URL still names the
  // variant the page was opened with, and a reload, bookmark or shared link
  // hands over that one instead of the chosen one.
  //
  // replaceState, not navigate: a real navigation re-runs the loader and the
  // product-changed effect then scrolls the page back to the top, neither of
  // which should happen when you tap a sibling SKU. The path is the same one
  // the loader treats as canonical, so a later reload lands without a redirect.
  const handleSelectVariant = useCallback((variant: any) => {
    setSelectedVariantId(variant.id);
    if (typeof window === "undefined") return;
    const path = buildProductPath(
      variant.id,
      variant?.product?.title,
      variant?.options,
      window.location.search,
    );
    if (path !== window.location.pathname + window.location.search) {
      window.history.replaceState(window.history.state, "", path);
    }
  }, []);

  const isOutOfStock = selectedVariant?.availability === 'out_of_stock' || (selectedVariant?.inventoryAvailable || 0) <= 0;
  const isLowStock = selectedVariant?.availability === 'low_stock';
  const canBeShipped = selectedVariant?.canBeShipped;
  const isPickupOnly = fulfillmentType === 'ship' && canBeShipped === false && !isOutOfStock;
  const selectedPrice = Number(selectedVariant?.price ?? 0);
  const selectedDefaultPrice =
    selectedVariant?.defaultPrice != null ? Number(selectedVariant.defaultPrice) : null;
  const hasDiscount =
    selectedDefaultPrice != null &&
    Number.isFinite(selectedDefaultPrice) &&
    Number.isFinite(selectedPrice) &&
    Math.round(selectedDefaultPrice * 100) > Math.round(selectedPrice * 100);
  const displayEventName =
    typeof selectedVariant?.eventName === "string"
      ? selectedVariant.eventName.trim()
      : "";
  const eventDiscountText = useMemo(() => {
    if (!hasDiscount) return "";

    const eventAmount = Number(selectedVariant?.eventAmount);
    const eventDiscountType = selectedVariant?.eventDiscountType;

    if (eventDiscountType === "fixed_discount" && Number.isFinite(eventAmount)) {
      return `$${eventAmount.toFixed(2)} off`;
    }

    if (eventDiscountType === "percentage_discount" && Number.isFinite(eventAmount)) {
      return `${Math.round(eventAmount)}% off`;
    }

    if (selectedDefaultPrice && selectedDefaultPrice > 0) {
      const percent = Math.round(
        ((selectedDefaultPrice - selectedPrice) / selectedDefaultPrice) * 100
      );
      return `${percent}% off`;
    }

    return "";
  }, [
    hasDiscount,
    selectedVariant?.eventAmount,
    selectedVariant?.eventDiscountType,
    selectedDefaultPrice,
    selectedPrice,
  ]);
  const eventEndsText = useMemo(() => {
    const finishAt = selectedVariant?.eventFinishAt;
    if (!finishAt) return "";

    const finishAtDate = new Date(finishAt);
    if (Number.isNaN(finishAtDate.getTime())) return "";

    return `ends ${formatDistanceToNow(finishAtDate, { addSuffix: true })}`;
  }, [selectedVariant?.eventFinishAt]);
  const eventSummaryText = useMemo(() => {
    const eventNameText = displayEventName && displayEventName !== "0" ? displayEventName : "";
    return [eventDiscountText, eventNameText, eventEndsText].filter(Boolean).join(", ");
  }, [eventDiscountText, displayEventName, eventEndsText]);
  const fullTitle = useMemo(() => {
    const baseTitle = selectedVariant?.product?.title?.trim() || "Untitled Product";
    const optionLabels =
      selectedVariant?.options?.filter((option: string) => !!option) || [];

    return optionLabels.length > 0
      ? `${baseTitle} - ${optionLabels.join(" / ")}`
      : baseTitle;
  }, [selectedVariant]);

  // Format discount badge based on type
  const discountBadgeText = useMemo(() => {
    if (!hasDiscount) return null;
    const { eventDiscountType, eventAmount, defaultPrice, price } = selectedVariant || {};
    if (eventDiscountType === 'fixed_discount' && eventAmount != null) {
      return `-$${eventAmount.toFixed(2)}`;
    }
    // Default to percentage (either explicit or calculated)
    if (eventDiscountType === 'percentage_discount' && eventAmount != null) {
      return `-${Math.round(eventAmount)}%`;
    }
    // Fallback: calculate percentage from price difference
    if (defaultPrice && price) {
      const percent = Math.round(((defaultPrice - price) / defaultPrice) * 100);
      return `-${percent}%`;
    }
    return null;
  }, [hasDiscount, selectedVariant]);

  // Cart-aware quantity
  const inventoryAvailable = selectedVariant?.inventoryAvailable || 0;
  const cartQuantity = items.find((i) => i.variantId === selectedVariant?.id)?.quantity || 0;
  const isInCart = cartQuantity > 0;
  const isLoading = isItemLoading(selectedVariant?.id);
  const canIncrement = inventoryAvailable > 0 && cartQuantity < inventoryAvailable;
  const hasDescription = !!productDescription;
  const hasCompatibility = compatibilityRows.length > 0;
  const hasProductType = !!productTypeLabel;
  const showDetailsSection = hasDescription || hasCompatibility || hasProductType;
  const visibleCompatibilityRows = compatibilityRows.slice(0, 8);
  const hiddenCompatibilityCount = Math.max(
    compatibilityRows.length - visibleCompatibilityRows.length,
    0
  );
  const hasRelatedProducts = relatedProducts.length > 0;
  const getCartQuantity = (variantId: string): number => {
    const item = items.find((i) => i.variantId === variantId);
    return item?.quantity || 0;
  };

  const stockOptions = useMemo(() => {
    if (inventoryAvailable <= 0) return [];
    return Array.from({ length: inventoryAvailable }, (_, i) => ({
      value: (i + 1).toString(),
      label: (i + 1).toString(),
    }));
  }, [inventoryAvailable]);

  const handleAddToCart = async () => {
    if (isOutOfStock || isPickupOnly) return;

    await addItem({
      variantId: selectedVariant.id,
      name: selectedVariant?.product?.title || "Product",
      sku: selectedVariant?.sku,
      price: selectedVariant?.price || 0,
      quantity: 1,
      stock: inventoryAvailable,
      availability: selectedVariant?.availability,
      canBeShipped: selectedVariant?.canBeShipped,
      imageUrl: selectedVariant?.mainPhoto?.thumbUrl || selectedVariant?.mainPhoto?.url,
      options: selectedVariant?.options,
    });

    toast.success("Added to cart", {
      description: `${selectedVariant?.product?.title} added to your cart`,
    });
  };

  const handleUpdateQuantity = (newQuantity: number) => {
    if (newQuantity > inventoryAvailable) {
      toast.error("Stock limit reached", {
        description: `Only ${inventoryAvailable} available`,
      });
      return;
    }
    updateItemQuantity(selectedVariant?.id, newQuantity);
  };

  const handleAddRelatedToCart = async (relatedVariant: any) => {
    if ((relatedVariant?.inventoryAvailable || 0) <= 0) {
      toast.error("Out of stock", {
        description: "This product is currently unavailable",
      });
      return;
    }

    await addItem({
      variantId: relatedVariant.id,
      name: relatedVariant?.product?.title || "Untitled Product",
      sku: relatedVariant?.sku,
      price: relatedVariant?.price || 0,
      quantity: 1,
      stock: relatedVariant?.inventoryAvailable || 0,
      availability: relatedVariant?.availability,
      canBeShipped: relatedVariant?.canBeShipped,
      imageUrl: relatedVariant?.mainPhoto?.thumbUrl || relatedVariant?.mainPhoto?.url,
      options: relatedVariant?.options,
    });
  };

  const handleUpdateRelatedQuantity = (relatedVariant: any, newQuantity: number) => {
    if (newQuantity > (relatedVariant?.inventoryAvailable || 0)) {
      toast.error("Stock limit reached", {
        description: `Only ${relatedVariant?.inventoryAvailable || 0} available`,
      });
      return;
    }
    updateItemQuantity(relatedVariant?.id, newQuantity);
  };

  if (!product) {
    return (
      <MainLayout>
        <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-16 text-center">
          <h1>Product Not Found</h1>
          <p className="mt-4 text-muted-foreground">
            The product you're looking for doesn't exist.
          </p>
          <Button asChild className="mt-8">
            <Link to={productsListLink}>Browse Products</Link>
          </Button>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-3 lg:py-4">
        {/* Back control. Always a history step back, so the product list it
            returns to restores its scroll position and loaded pages. The label
            reflects where that step lands once the client has mounted.
            Spacing matches the order detail back link. */}
        <button
          onClick={() => navigate(-1)}
          className="group relative z-10 inline-flex items-center gap-2 px-2 py-2 -ml-2 -mt-2 text-sm text-muted-foreground hover:text-foreground active:text-foreground transition-colors mb-1 lg:mb-2 touch-manipulation"
        >
          {showProductsBack
            ? <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
            : <ArrowUUpLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />}
          {showProductsBack ? "Back to Products" : "Back to Previous Page"}
        </button>

        <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
          <div className="grid gap-5 lg:grid-cols-2 lg:gap-8">
            {/* Product Image */}
            <div className="space-y-3">
              <div className="relative aspect-square overflow-hidden rounded-xl border border-border bg-card">
                {mainImageUrl ? (
                  <img
                    src={mainImageUrl}
                    alt={`${selectedVariant?.product?.title || "Product"} — SKU ${selectedVariant?.sku || "N/A"}`}
                    className="h-full w-full object-cover"
                    width={800}
                    height={800}
                    loading="eager"
                    decoding="async"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-muted">
                    <Package className="h-32 w-32 text-muted-foreground/30" />
                  </div>
                )}

                {/* Discount Badge */}
                {hasDiscount && discountBadgeText && (
                  <Badge className="absolute left-4 top-4 bg-primary text-primary-foreground">
                    {discountBadgeText}
                  </Badge>
                )}

                {/* Low Stock Badge */}
                {isLowStock && !isOutOfStock && (
                  <Badge
                    variant="outline"
                    className="absolute right-4 top-4 border-amber-600/25 bg-amber-50 text-amber-800 backdrop-blur-sm dark:border-amber-400/30 dark:bg-amber-950/90 dark:text-amber-300"
                  >
                    Low Stock
                  </Badge>
                )}

                {/* Out of Stock Overlay */}
                {isOutOfStock && (
                  <div className="absolute inset-0 flex items-center justify-center bg-background/30 backdrop-blur-[1px]">
                    <Badge variant="secondary" className="text-lg px-4 py-2">
                      Out of Stock
                    </Badge>
                  </div>
                )}

                {/* Pickup Only Overlay - when shipping selected but item can't be shipped */}
                {isPickupOnly && (
                  <div className="absolute inset-0 flex items-center justify-center bg-background/40 backdrop-blur-[1px]">
                    <Badge variant="outline" className="text-lg px-4 py-2 border-primary/50 bg-background/90 text-primary shadow-sm backdrop-blur-sm">
                      <MapPin className="mr-2 h-4 w-4" />
                      Pickup Only
                    </Badge>
                  </div>
                )}
              </div>

              {galleryImages.length > 1 && (
                <div className="grid grid-cols-4 gap-3 sm:grid-cols-5">
                  {galleryImages.map((image: any, index: number) => {
                    const isActive = mainImageUrl === image.url;
                    return (
                      <button
                        type="button"
                        key={image.id || image.url || index}
                        onClick={() => setSelectedImageUrl(image.url)}
                        aria-label={`View image ${index + 1}`}
                        className={`aspect-square overflow-hidden rounded-lg border transition-all ${isActive
                          ? "border-primary ring-2 ring-primary/30"
                          : "border-border hover:border-primary/60"
                          }`}
                      >
                        <img
                          src={image.thumbUrl || image.url}
                          alt={`${selectedVariant?.product?.title || "Product"} thumbnail ${index + 1}`}
                          className="h-full w-full object-cover"
                          width={120}
                          height={120}
                          loading="lazy"
                          decoding="async"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Product Info */}
            <div className="flex flex-col">
              {/* Full Title */}
              <div>
                <h1 className="lg:text-2xl text-xl font-semibold leading-tight">
                  {fullTitle}
                </h1>
              </div>

              {/* SKU */}
              <div className="mt-2">
                <p className="font-mono text-sm text-muted-foreground">
                  SKU: {selectedVariant?.sku || "N/A"}
                </p>
              </div>

              {/* Price and Event Pricing Data */}
              <div className="mt-2">
                <div className="flex items-baseline gap-3">
                  <span className="text-lg font-bold text-foreground">
                    ${selectedPrice.toFixed(2)}
                  </span>
                  {hasDiscount && (
                    <span className="text-xl text-muted-foreground line-through">
                      ${selectedDefaultPrice!.toFixed(2)}
                    </span>
                  )}
                </div>
                {eventSummaryText && (
                  <div className="mt-2">
                    <p className="text-sm text-muted-foreground">{eventSummaryText}</p>
                  </div>
                )}
              </div>

              {/* Options to choose a variant */}
              <div className="mt-2">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  Options to Choose a Variant
                </p>
                {variants.length > 1 ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {variants.map((variant: any) => (
                      <Button
                        key={variant.id}
                        variant={
                          variant.id === selectedVariantId ? "default" : "outline"
                        }
                        size="sm"
                        onClick={() => handleSelectVariant(variant)}
                        className="font-mono"
                      >
                        {variant.sku}
                      </Button>
                    ))}
                  </div>
                ) : selectedVariant?.options?.filter(Boolean).length > 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    {selectedVariant.options.filter(Boolean).join(" / ")}
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">
                    No alternate variants available.
                  </p>
                )}
              </div>

              {/* Availability */}
              <div className="mt-2">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Availability</p>
                <div className="mt-2 flex items-center gap-2">
                  {isOutOfStock ? (
                    <Badge variant="secondary">Out of Stock</Badge>
                  ) : isLowStock ? (
                    <Badge
                      variant="outline"
                      className="border-amber-600/25 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300"
                    >
                      Low Stock - {selectedVariant?.inventoryAvailable} left
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-primary/50 text-foreground"
                    >
                      <Check className="mr-1 h-3 w-3" />
                      {selectedVariant?.inventoryAvailable} in stock
                    </Badge>
                  )}
                </div>
              </div>

              <Separator className="my-4" />

              {/* Delivery Options */}
              <div className="space-y-3">
                <h3 className="text-sm font-medium">Delivery Options</h3>
                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                  <MapPin className="h-4 w-4 text-primary" />
                  <span>Pickup available at {locations.length} locations</span>
                </div>
                {canBeShipped ? (
                  <div className="flex items-center gap-3 text-sm text-muted-foreground">
                    <Truck className="h-4 w-4 text-primary" />
                    <span>Shipping available</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 text-sm text-muted-foreground">
                    <Truck className="h-4 w-4" />
                    <span>Shipping not available for this item</span>
                  </div>
                )}
              </div>

              <Separator className="my-4" />

              {/* Quantity & Add to Cart */}
              {isInCart ? (
                <div>
                  <h3 className="text-sm font-medium mb-3">Quantity in Cart</h3>
                  <div className="flex items-center gap-3">
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={`Decrease quantity of ${fullTitle}`}
                      onClick={() => handleUpdateQuantity(cartQuantity - 1)}
                      disabled={isOutOfStock || isLoading}
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <div className={isLoading || isOutOfStock ? 'opacity-60' : ''}>
                      <SearchableSelect
                        options={stockOptions}
                        value={cartQuantity.toString()}
                        onValueChange={(val) => handleUpdateQuantity(parseInt(val))}
                        placeholder={cartQuantity.toString()}
                        searchPlaceholder="Qty..."
                        disabled={isOutOfStock}
                        ariaLabel={`Quantity for ${fullTitle}`}
                        triggerClassName="w-20 h-10 text-sm px-2 justify-center [&>svg:last-child]:hidden"
                      />
                    </div>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={`Increase quantity of ${fullTitle}`}
                      onClick={() => handleUpdateQuantity(cartQuantity + 1)}
                      disabled={isOutOfStock || isLoading || !canIncrement}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    {isLoading && (
                      <SpinnerGap className="h-4 w-4 animate-spin text-muted-foreground" />
                    )}
                  </div>
                </div>
              ) : (
                <Button
                  size="lg"
                  className="w-full text-lg"
                  disabled={isOutOfStock || isPickupOnly || isLoading}
                  onClick={handleAddToCart}
                >
                  {isLoading ? (
                    <SpinnerGap className="mr-2 h-5 w-5 animate-spin" />
                  ) : isPickupOnly ? (
                    <MapPin className="mr-2 h-5 w-5" />
                  ) : (
                    <ShoppingCart className="mr-2 h-5 w-5" />
                  )}
                  {isOutOfStock
                    ? "Out of Stock"
                    : isPickupOnly
                      ? "Pickup Only"
                      : "Add to Cart"}
                </Button>
              )}
            </div>
          </div>
        </section>

        {/* Description + Support */}
        <div className="mt-4 grid gap-4 lg:grid-cols-3 lg:items-start">
          {showDetailsSection && (
            <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6 lg:col-span-2">
              <Badge variant="outline" className="mb-2 font-mono">
                SKU: {selectedVariant?.sku || "N/A"}
              </Badge>
              <h4 className="mb-0">Product Description</h4>
              {hasDescription ? (
                <div
                  className="mt-2 text-sm leading-7 text-muted-foreground [&_p]:mb-3 [&_p:last-child]:mb-0"
                  dangerouslySetInnerHTML={{ __html: productDescription }}
                />
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">
                  No product description available.
                </p>
              )}

              {/* Detail accordions. One rule between rows and nothing else:
                  the section already sits in a bordered card, so boxing each
                  value inside it drew a line around a line. last:border-b-0
                  drops the trailing rule that otherwise lands right on top of
                  the card's own bottom border. */}
              <div className="mt-4 border-t border-border">
                <div className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setIsCompatibilityOpen((prev) => !prev)}
                    className="flex w-full items-center justify-between py-4 text-left"
                    aria-expanded={isCompatibilityOpen}
                  >
                    <span className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
                      Compatibility
                    </span>
                    <span className="text-2xl leading-none text-muted-foreground">
                      {isCompatibilityOpen ? "-" : "+"}
                    </span>
                  </button>

                  {isCompatibilityOpen && (
                    <div className="pb-4">
                      {hasCompatibility ? (
                        <>
                          {/* A definition list, not a bordered table: the make
                              column is carried by weight rather than by a rule,
                              and the rows need only a hairline between them. */}
                          <dl className="divide-y divide-border/60 text-sm">
                            {visibleCompatibilityRows.map(
                              (
                                compatibility: { make: string; details: string },
                                index: number
                              ) => (
                                <div
                                  key={`${compatibility.make}-${compatibility.details}-${index}`}
                                  className="grid gap-0.5 py-2 sm:grid-cols-[minmax(0,12rem)_1fr] sm:gap-4"
                                >
                                  <dt className="font-medium text-foreground">
                                    {compatibility.make}
                                  </dt>
                                  <dd className="text-muted-foreground">
                                    {compatibility.details}
                                  </dd>
                                </div>
                              )
                            )}
                          </dl>
                          {hiddenCompatibilityCount > 0 && (
                            <p className="mt-2 text-sm text-muted-foreground">
                              +{hiddenCompatibilityCount} more compatibility records
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="mt-0 text-sm text-muted-foreground">
                          Not specified
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setIsProductTypeOpen((prev) => !prev)}
                    className="flex w-full items-center justify-between py-4 text-left"
                    aria-expanded={isProductTypeOpen}
                  >
                    <span className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
                      Product Type
                    </span>
                    <span className="text-2xl leading-none text-muted-foreground">
                      {isProductTypeOpen ? "-" : "+"}
                    </span>
                  </button>

                  {isProductTypeOpen && (
                    <div className="pb-4">
                      <p className="mt-0 text-sm text-muted-foreground">
                        {productTypeLabel || "Not specified"}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          <aside
            className={`self-start h-fit rounded-2xl border border-border bg-gradient-to-br from-primary/20 via-card to-card p-4 shadow-card sm:p-6 ${showDetailsSection ? "" : "lg:col-span-3"
              }`}
          >
            <h4 className="text-primary">Need Help?</h4>
            <p className="mt-2 text-sm text-muted-foreground">
              Not sure if this part fits your vehicle? Our experts are here to help you
              find the perfect match.
            </p>
            <Button
              type="button"
              className="mt-6 w-full"
              onClick={() => {
                showIntercom();
              }}
            >
              <ChatCircle className="mr-2 h-4 w-4" />
              Contact Support
            </Button>
          </aside>
        </div>

        {/* Related Products */}
        {hasRelatedProducts && (
          <section className="mt-4">
            <div className="mb-3 flex items-center gap-3">
              <h2 className="lg:text-3xl text-2xl font-semibold">Related Products</h2>
              <div className="h-px flex-1 bg-border/60" />
            </div>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
              {relatedProducts.map((relatedVariant: any) => (
                <ProductCard
                  key={relatedVariant.id}
                  source="pdp"
                  id={relatedVariant.id}
                  title={relatedVariant?.product?.title || "Untitled Product"}
                  sku={relatedVariant?.sku || "N/A"}
                  price={relatedVariant?.price || 0}
                  defaultPrice={relatedVariant?.defaultPrice}
                  eventName={relatedVariant?.eventName}
                  eventAmount={relatedVariant?.eventAmount}
                  eventDiscountType={relatedVariant?.eventDiscountType}
                  imageUrl={relatedVariant?.mainPhoto?.url || relatedVariant?.mainPhoto?.thumbUrl}
                  inventoryAvailable={relatedVariant?.inventoryAvailable || 0}
                  availability={relatedVariant?.availability}
                  canBeShipped={relatedVariant?.canBeShipped}
                  fulfillmentType={fulfillmentType}
                  options={relatedVariant?.options}
                  cartQuantity={getCartQuantity(relatedVariant.id)}
                  isLoading={isItemLoading(relatedVariant.id)}
                  onAddToCart={() => handleAddRelatedToCart(relatedVariant)}
                  onUpdateQuantity={(_, quantity) => handleUpdateRelatedQuantity(relatedVariant, quantity)}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </MainLayout>
  );
}
