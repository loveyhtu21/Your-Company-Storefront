"use client";

import { useCallback, useMemo } from "react";
import { ProductCard } from "./product-card";
import { Skeleton } from "~/components/ui/skeleton";
import { useCartActions } from "~/lib/hooks";
import { useCartStore } from "~/lib/stores";
import { toast } from "sonner";
import { SpinnerGap } from "@phosphor-icons/react";
import type { LayoutMode } from "./product-card";

type AvailabilityStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

interface Product {
  id: string;
  sku: string;
  price: number;
  defaultPrice?: number | null;
  eventName?: string | null;
  eventAmount?: number | null;
  eventDiscountType?: 'percentage_discount' | 'fixed_discount' | null;
  inventoryAvailable: number;
  availability?: AvailabilityStatus | null;
  canBeShipped?: boolean | null;
  options?: string[];
  mainPhoto?: {
    url?: string | null;
    thumbUrl?: string | null;
  } | null;
  product?: {
    title?: string;
  };
}

interface ProductGridProps {
  products: Product[];
  isLoading?: boolean;
  isFiltering?: boolean;
  isLoadingMore?: boolean;
  layout?: LayoutMode;
}

export function ProductGrid({
  products,
  isLoading,
  isFiltering,
  isLoadingMore,
  layout = 'vertical',
}: ProductGridProps) {
  const { items, addItem, updateItemQuantity, isItemLoading } = useCartActions();
  const { fulfillmentType } = useCartStore();
  const isHorizontal = layout === 'horizontal';

  const productsById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products]
  );

  const cartQuantityById = useMemo(
    () => new Map(items.map((item) => [item.variantId, item.quantity])),
    [items]
  );

  const handleAddToCart = useCallback(async (productId: string) => {
    const product = productsById.get(productId);
    if (!product) return;

    if (product.inventoryAvailable <= 0) {
      toast.error("Out of stock", {
        description: "This product is currently unavailable",
      });
      return;
    }

    // Add to cart with automatic server sync for authenticated users
    // No toast - the quantity counter will show the update
    await addItem({
      variantId: product.id,
      name: product.product?.title || "Untitled Product",
      sku: product.sku,
      price: product.price,
      quantity: 1,
      stock: product.inventoryAvailable,
      availability: product.availability ?? undefined,
      canBeShipped: product.canBeShipped ?? undefined,
      imageUrl: product.mainPhoto?.thumbUrl || product.mainPhoto?.url,
      options: product.options,
    });
  }, [addItem, productsById]);

  const handleUpdateQuantity = useCallback((productId: string, newQuantity: number) => {
    const product = productsById.get(productId);
    if (!product) return;

    if (newQuantity > product.inventoryAvailable) {
      toast.error("Stock limit reached", {
        description: `Only ${product.inventoryAvailable} available`,
      });
      return;
    }

    // Update quantity (or remove if 0)
    updateItemQuantity(productId, newQuantity);
  }, [productsById, updateItemQuantity]);

  if (isLoading) {
    return (
      <div className={`${isHorizontal ? 'flex flex-col gap-3' : 'grid gap-4 items-stretch grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'}`}>
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className={isHorizontal ? '' : 'h-full'}>
            <ProductCardSkeleton delay={i} layout={layout} />
          </div>
        ))}
      </div>
    );
  }

  if (!isFiltering && products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <p className="text-lg text-muted-foreground">No products found</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Try adjusting your search or filters
        </p>
      </div>
    );
  }

  return (
    <div className="relative">
      {/* Filtering overlay. pointer-events-none: this is progress feedback, not
          a modal. Without it the overlay sits over the whole grid and eats the
          click that lands on it, which reads as "the first click did nothing". */}
      {isFiltering && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-start justify-center pt-32 bg-background/60 backdrop-blur-[1px] rounded-lg transition-opacity duration-200">
          <div className="flex flex-col items-center gap-3">
            <SpinnerGap className="h-8 w-8 animate-spin text-primary" />
            <span className="text-sm font-medium text-muted-foreground">
              Updating products...
            </span>
          </div>
        </div>
      )}

      {/* Product grid - shown with reduced opacity when filtering */}
      <div
        className={`transition-opacity duration-200 ${isHorizontal
          ? 'flex flex-col gap-3'
          : 'grid gap-4 items-stretch grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
          } ${isFiltering ? "opacity-40" : "opacity-100"}`}
      >
        {isFiltering && products.length === 0
          ? // Show skeletons when filtering with no existing products
          Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className={isHorizontal ? '' : 'h-full'}>
              <ProductCardSkeleton delay={i} layout={layout} />
            </div>
          ))
          : products.map((product) => (
            <div
              key={product.id}
              className={isHorizontal ? '' : 'h-full'}
            >
              <ProductCard
                id={product.id}
                title={product.product?.title || "Untitled Product"}
                sku={product.sku}
                price={product.price}
                defaultPrice={product.defaultPrice}
                eventName={product.eventName}
                eventAmount={product.eventAmount}
                eventDiscountType={product.eventDiscountType}
                imageUrl={product.mainPhoto?.url || product.mainPhoto?.thumbUrl}
                inventoryAvailable={product.inventoryAvailable}
                availability={product.availability}
                canBeShipped={product.canBeShipped}
                fulfillmentType={fulfillmentType}
                options={product.options}
                cartQuantity={cartQuantityById.get(product.id) || 0}
                isLoading={isItemLoading(product.id)}
                layout={layout}
                onAddToCart={handleAddToCart}
                onUpdateQuantity={handleUpdateQuantity}
              />
            </div>
          ))}
      </div>

      {/* Infinite scroll skeleton loader */}
      {isLoadingMore && (
        <div className={`${isHorizontal ? 'mt-3 flex flex-col gap-3' : 'mt-6 grid gap-6 items-stretch grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'}`}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={`load-more-${i}`} className={isHorizontal ? '' : 'h-full'}>
              <ProductCardSkeleton delay={i} layout={layout} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ProductCardSkeleton({ delay, layout = 'vertical' }: { delay: number; layout?: LayoutMode }) {
  const isHorizontal = layout === 'horizontal';

  if (isHorizontal) {
    return (
      <div
        className="animate-fade-in-up flex flex-row gap-4 p-4 border border-border rounded-lg bg-card opacity-60"
        style={{ animationDelay: `${delay * 50}ms` }}
      >
        <Skeleton className="h-44 w-44 sm:h-52 sm:w-52 flex-shrink-0 rounded-md bg-muted animate-pulse" />
        <div className="flex-1 flex flex-col min-w-0">
          <Skeleton className="h-5 w-full animate-pulse" />
          <Skeleton className="mt-1 h-5 w-3/4 animate-pulse" />
          <Skeleton className="mt-2 h-3 w-16 animate-pulse" />
          <Skeleton className="mt-3 h-6 w-24 animate-pulse" />
          <div className="mt-auto pt-2">
            <Skeleton className="h-9 w-28 rounded-md animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="animate-fade-in-up flex h-full flex-col rounded-lg border border-border bg-card p-4 opacity-60"
      style={{ animationDelay: `${delay * 50}ms` }}
    >
      <Skeleton className="aspect-square w-full flex-shrink-0 rounded-md animate-pulse" />
      <Skeleton className="mt-3 h-3 w-16 animate-pulse" />
      <Skeleton className="mt-1 h-10 w-full animate-pulse" />
      <Skeleton className="mt-1 h-4 w-full animate-pulse" />
      <Skeleton className="mt-2 h-14 w-full animate-pulse" />
      <Skeleton className="mt-auto h-9 w-full animate-pulse" />
    </div>
  );
}
