import { memo, useMemo } from "react";
import { Link, useLocation } from "react-router";
import { ShoppingCart, Package, Minus, Plus, SpinnerGap, MapPin, Eye } from "@phosphor-icons/react";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { SearchableSelect } from "~/components/ui/searchable-select";
import { buildProductPath } from "~/lib/slug";

// Pickup-only is a status, not a disabled action — render it at full opacity
// with a primary-tinted treatment. (The on-image "Pickup Only" badge instead
// sits on a solid bg-background chip, since a tint is illegible over photos.)
const pickupOnlyButtonClasses =
  "disabled:opacity-100 border border-primary/40 bg-primary/10 text-primary";

type AvailabilityStatus = 'in_stock' | 'low_stock' | 'out_of_stock';
type FulfillmentType = 'pick_up' | 'ship' | 'delivery';
export type LayoutMode = 'vertical' | 'horizontal';

interface ProductCardProps {
  id: string;
  title: string;
  sku: string;
  price: number;
  defaultPrice?: number | null;
  eventName?: string | null;
  eventAmount?: number | null;
  eventDiscountType?: 'percentage_discount' | 'fixed_discount' | null;
  imageUrl?: string | null;
  inventoryAvailable: number;
  availability?: AvailabilityStatus | null;
  canBeShipped?: boolean | null;
  /** Current fulfillment type selected */
  fulfillmentType?: FulfillmentType;
  options?: string[];
  /** Current quantity in cart (0 if not in cart) */
  cartQuantity?: number;
  /** Whether cart operation is in progress */
  isLoading?: boolean;
  /** Layout mode - vertical (default) or horizontal */
  layout?: LayoutMode;
  /**
   * Where this card is rendered. 'plp' (the product list) lets the detail
   * page send the shopper back to the list through history, restoring scroll.
   * 'pdp' (a related product on another detail page) sends its back control
   * one step back instead of promising the list. Passed explicitly rather
   * than read from the URL, because the list route stays mounted while a
   * detail renders in its outlet, so its own cards would otherwise see the
   * detail path.
   */
  source?: 'plp' | 'pdp';
  onAddToCart?: (id: string) => void;
  onUpdateQuantity?: (id: string, quantity: number) => void;
}

function ProductCardComponent({
  id,
  title,
  sku,
  price,
  defaultPrice,
  eventName,
  eventAmount,
  eventDiscountType,
  imageUrl,
  inventoryAvailable,
  availability,
  canBeShipped,
  fulfillmentType = 'pick_up',
  options,
  cartQuantity = 0,
  isLoading = false,
  layout = 'vertical',
  source = 'plp',
  onAddToCart,
  onUpdateQuantity,
}: ProductCardProps) {
  const location = useLocation();
  const isHorizontal = layout === 'horizontal';
  const isOutOfStock = availability === 'out_of_stock' || inventoryAvailable <= 0;
  const isLowStock = availability === 'low_stock';
  // When shipping is selected, items that can't be shipped are "pickup only"
  const isPickupOnly = fulfillmentType === 'ship' && canBeShipped === false && !isOutOfStock;
  const hasDiscount = !!(defaultPrice && defaultPrice > price);

  // Format discount badge based on type
  const discountBadgeText = useMemo(() => {
    if (!hasDiscount) return null;
    if (eventDiscountType === 'fixed_discount' && eventAmount != null) {
      return `-$${eventAmount.toFixed(2)}`;
    }
    // Default to percentage (either explicit or calculated)
    if (eventDiscountType === 'percentage_discount' && eventAmount != null) {
      return `-${Math.round(eventAmount)}%`;
    }
    // Fallback: calculate percentage from price difference
    const percent = Math.round(((defaultPrice! - price) / defaultPrice!) * 100);
    return `-${percent}%`;
  }, [hasDiscount, eventDiscountType, eventAmount, defaultPrice, price]);

  const isInCart = cartQuantity > 0;
  const canIncrement = inventoryAvailable > 0 && cartQuantity < inventoryAvailable;

  const stockOptions = useMemo(() => {
    if (!isInCart || inventoryAvailable <= 0) return [];
    return Array.from({ length: inventoryAvailable }, (_, i) => ({
      value: (i + 1).toString(),
      label: (i + 1).toString(),
    }));
  }, [inventoryAvailable, isInCart]);

  const handleDecrement = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (cartQuantity > 0) {
      onUpdateQuantity?.(id, cartQuantity - 1);
    }
  };

  const handleIncrement = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (canIncrement) {
      onUpdateQuantity?.(id, cartQuantity + 1);
    }
  };

  const handleQuantitySelect = (value: string) => {
    const newQuantity = parseInt(value);
    if (!isNaN(newQuantity) && newQuantity >= 0 && newQuantity <= inventoryAvailable) {
      onUpdateQuantity?.(id, newQuantity);
    }
  };

  const productDetailLink = buildProductPath(id, title, options, location.search);
  const productDetailState = { from: source } as const;

  // Shared cart button
  const cartButton = isInCart ? (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon"
        aria-label={`Decrease quantity of ${title}`}
        className="h-8 w-8"
        onClick={handleDecrement}
        disabled={isOutOfStock || isLoading}
      >
        <Minus className="h-4 w-4" aria-hidden="true" />
      </Button>
      <div className={isLoading || isOutOfStock ? 'opacity-60' : ''} onClick={(e) => e.stopPropagation()}>
        <SearchableSelect
          options={stockOptions}
          value={cartQuantity.toString()}
          onValueChange={(val) => handleQuantitySelect(val)}
          placeholder={cartQuantity.toString()}
          searchPlaceholder="Qty..."
          disabled={isOutOfStock}
          ariaLabel={`Quantity for ${title}`}
          triggerClassName="w-12 h-8 text-sm px-1 justify-center [&>svg:last-child]:hidden"
        />
      </div>
      <Button
        variant="outline"
        size="icon"
        aria-label={`Increase quantity of ${title}`}
        className="h-8 w-8"
        onClick={handleIncrement}
        disabled={isOutOfStock || isLoading || !canIncrement}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  ) : (
    <Button
      size="sm"
      className={`h-8 px-3 text-xs transition-all whitespace-nowrap ${!isOutOfStock && isPickupOnly ? pickupOnlyButtonClasses : ""}`}
      disabled={isOutOfStock || isPickupOnly || isLoading}
      onClick={(e) => {
        e.preventDefault();
        onAddToCart?.(id);
      }}
    >
      {isLoading ? (
        <SpinnerGap className="mr-1 h-3 w-3 animate-spin" />
      ) : isPickupOnly ? (
        <MapPin className="mr-1 h-3 w-3" />
      ) : (
        <ShoppingCart className="mr-1 h-3 w-3" />
      )}
      {isOutOfStock ? "Out of Stock" : isPickupOnly ? "Pickup Only" : "Add to Cart"}
    </Button>
  );

  // Horizontal Layout (Amazon-style boxed design)
  if (isHorizontal) {
    return (
      <div className="group flex flex-row gap-4 p-4 border border-border rounded-lg bg-card hover:border-primary/50 transition-colors">
        {/* Image - Left side, larger like Amazon */}
        <Link to={productDetailLink} state={productDetailState} className="block flex-shrink-0 w-44 sm:w-52 relative">
          <div className="aspect-square overflow-hidden bg-muted rounded-md">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={`${title} — SKU ${sku}`}
                className="h-full w-full object-cover"
                width={240}
                height={240}
                loading="lazy"
                decoding="async"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Package className="h-12 w-12 text-muted-foreground/20" />
              </div>
            )}
          </div>

          {/* Discount Badge - Top left on image */}
          {hasDiscount && discountBadgeText && (
            <div className="absolute -top-1 -left-1">
              <Badge className="text-xs bg-primary text-primary-foreground px-1.5 py-0.5 rounded-md shadow-sm">
                {discountBadgeText}
              </Badge>
            </div>
          )}

          {/* Out of Stock Badge - On image */}
          {isOutOfStock && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/70 rounded-md">
              <span className="text-xs font-medium text-muted-foreground bg-background/90 px-2 py-1 rounded">Out of Stock</span>
            </div>
          )}

          {/* Pickup Only Badge - On image */}
          {isPickupOnly && (
            <div className="absolute bottom-1 left-1">
              <Badge variant="outline" className="text-xs border-primary/50 bg-background/90 text-primary shadow-sm backdrop-blur-sm whitespace-nowrap px-1.5 py-0.5 rounded-md">
                <MapPin className="mr-0.5 h-3 w-3" />
                Pickup
              </Badge>
            </div>
          )}
        </Link>

        {/* Content - Right side, Amazon-style clean layout */}
        <div className="flex flex-1 flex-col min-w-0">
          {/* Title - Larger, bold like Amazon */}
          <Link to={productDetailLink} state={productDetailState} className="block mb-1">
            <h3
              className="text-base font-medium text-foreground hover:text-primary hover:underline transition-colors line-clamp-2"
              title={title}
            >
              {title}
            </h3>
          </Link>

          {/* SKU - Small text */}
          <p className="text-xs text-muted-foreground mb-1">{sku}</p>

          {/* Options - If any */}
          {options && options.filter(Boolean).length > 0 && (
            <p
              className="text-xs text-muted-foreground mb-2 line-clamp-1"
              title={options.filter(Boolean).join(" / ")}
            >
              {options.filter(Boolean).join(" / ")}
            </p>
          )}

          {/* Price Section - Amazon style with strikethrough */}
          <div className="flex items-baseline gap-2 mb-1">
            <span className="!text-[28px] !font-semibold text-foreground">
              ${price.toFixed(2)}
            </span>
            {hasDiscount && (
              <span className="text-sm text-muted-foreground line-through">
                ${defaultPrice?.toFixed(2)}
              </span>
            )}
          </div>

          {/* Event info if discount */}
          {hasDiscount && eventName && (
            <p className="text-xs text-muted-foreground mb-1">{eventName}</p>
          )}

          {/* Low Stock Warning */}
          {isLowStock && !isOutOfStock && (
            <p className="text-xs text-amber-600 dark:text-amber-400 mb-2">
              Low Stock
            </p>
          )}

          {/* Cart Section */}
          <div className="mt-auto pt-2 flex items-center gap-3">
            {isInCart ? (
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`Decrease quantity of ${title}`}
                  className="h-8 w-8 rounded-md"
                  onClick={handleDecrement}
                  disabled={isOutOfStock || isLoading}
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </Button>
                <span className="text-sm font-medium w-8 text-center">{cartQuantity}</span>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`Increase quantity of ${title}`}
                  className="h-8 w-8 rounded-md"
                  onClick={handleIncrement}
                  disabled={isOutOfStock || isLoading || !canIncrement}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                className={`h-9 px-4 text-sm font-medium rounded-md bg-primary hover:bg-primary/90 text-black shadow-sm ${!isOutOfStock && isPickupOnly ? pickupOnlyButtonClasses : ""}`}
                disabled={isOutOfStock || isPickupOnly || isLoading}
                onClick={(e) => {
                  e.preventDefault();
                  onAddToCart?.(id);
                }}
              >
                {isLoading ? (
                  <SpinnerGap className="h-4 w-4 animate-spin" />
                ) : isOutOfStock ? (
                  "Out of Stock"
                ) : isPickupOnly ? (
                  <>
                    <MapPin className="mr-1 h-3.5 w-3.5" />
                    Pickup Only
                  </>
                ) : (
                  "Add to Cart"
                )}
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Vertical Layout (Default - Desktop & Mobile default)
  return (
    <Card className="group relative flex h-full flex-col overflow-hidden border-border bg-card transition-all duration-300 hover:border-primary/50 hover:shadow-lg hover:shadow-primary/5 py-0 gap-0">
      {/* Discount Badge - Top left */}
      {hasDiscount && discountBadgeText && (
        <Badge className="absolute left-3 top-3 z-10 bg-primary text-primary-foreground">
          {discountBadgeText}
        </Badge>
      )}

      {/* Low Stock Badge - Top right */}
      {isLowStock && !isOutOfStock && (
        <Badge
          variant="outline"
          className="absolute right-3 top-3 z-10 border-amber-600/25 bg-amber-50 text-amber-800 backdrop-blur-sm dark:border-amber-400/30 dark:bg-amber-950/90 dark:text-amber-300"
        >
          Low Stock
        </Badge>
      )}

      {/* Image - Fixed aspect ratio container with hover overlay */}
      <div className="relative flex-shrink-0">
        <Link to={productDetailLink} state={productDetailState} className="block">
          <div className="aspect-square overflow-hidden bg-muted">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={`${title} — SKU ${sku}`}
                className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 ${isOutOfStock || isPickupOnly ? 'opacity-60' : ''}`}
                width={400}
                height={400}
                loading="lazy"
                decoding="async"
              />
            ) : (
              <div className={`flex h-full w-full items-center justify-center ${isOutOfStock || isPickupOnly ? 'opacity-60' : ''}`}>
                <Package className="h-16 w-16 text-muted-foreground/30" />
              </div>
            )}
          </div>
        </Link>

        {/* Hover overlay with View icon */}
        {!isOutOfStock && !isPickupOnly && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/40 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
            <Link
              to={productDetailLink}
              state={productDetailState}
              className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full bg-white text-neutral-900 shadow-lg transition-transform duration-200 hover:scale-110 hover:bg-primary hover:text-primary-foreground"
              title="View details"
            >
              <Eye className="h-5 w-5" />
            </Link>
          </div>
        )}

        {/* Out of Stock Badge - On image, center */}
        {isOutOfStock && (
          <div className="absolute inset-0 z-10 flex items-center justify-center">
            <Badge variant="secondary" className="text-sm">
              Out of Stock
            </Badge>
          </div>
        )}

        {/* Pickup Only Badge - On image, center */}
        {isPickupOnly && (
          <div className="absolute inset-0 z-10 flex items-center justify-center">
            <Badge variant="outline" className="text-sm border-primary/50 bg-background/90 text-primary shadow-sm backdrop-blur-sm">
              <MapPin className="mr-1 h-3 w-3" />
              Pickup Only
            </Badge>
          </div>
        )}
      </div>

      {/* Content - Flex layout with fixed sections */}
      <CardContent className="flex flex-1 flex-col p-4 gap-1.5">
        {/* SKU - Fixed height */}
        <p className="h-4 text-xs font-mono text-muted-foreground mb-0.5">{sku}</p>

        {/* Title - Fixed 2-line height with line-clamp */}
        <Link to={productDetailLink} state={productDetailState} className="block">
          <h3
            className="h-10 text-sm font-medium line-clamp-2 hover:text-primary transition-colors"
            title={title}
          >
            {title}
          </h3>
        </Link>

        {/* Options - Fixed height container, shows empty space if no options */}
        <div className="h-4 -mt-0.5">
          {options && options.filter(Boolean).length > 0 && (
            <p
              className="text-xs text-muted-foreground line-clamp-1"
              title={options.filter(Boolean).join(" / ")}
            >
              {options.filter(Boolean).join(" / ")}
            </p>
          )}
        </div>

        {/* Price Section - Fixed height container */}
        <div className="my-1 h-12 flex-shrink-0">
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-bold text-foreground">
              ${price.toFixed(2)}
            </span>
            {hasDiscount && (
              <span className="text-sm text-muted-foreground line-through">
                ${defaultPrice.toFixed(2)}
              </span>
            )}
          </div>
          {/* Event name - Fixed height, shows empty space if no event */}
          <div className="h-4">
            {hasDiscount && eventName && (
              <p className="text-xs text-muted-foreground">{eventName}</p>
            )}
          </div>
        </div>

        {/* Add to Cart / Quantity Controls - Fixed height container at bottom.
            h-9, not h-8: the in-cart state puts h-9 stepper buttons and an h-9
            quantity trigger in here, so a shorter box leaves them overflowing
            into the card's bottom padding and the two states stop lining up
            across a row. */}
        <div className="mt-auto h-9 flex-shrink-0">
          {isInCart ? (
            /* Quantity Counter with Dropdown */
            <div className="flex items-center justify-center gap-1">
              <Button
                variant="outline"
                size="icon"
                aria-label={`Decrease quantity of ${title}`}
                className="h-9 w-9"
                onClick={handleDecrement}
                disabled={isOutOfStock || isLoading}
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </Button>
              <div className={isLoading || isOutOfStock ? 'opacity-60' : ''} onClick={(e) => e.stopPropagation()}>
                <SearchableSelect
                  options={stockOptions}
                  value={cartQuantity.toString()}
                  onValueChange={(val) => handleQuantitySelect(val)}
                  placeholder={cartQuantity.toString()}
                  searchPlaceholder="Qty..."
                  disabled={isOutOfStock}
                  ariaLabel={`Quantity for ${title}`}
                  triggerClassName="w-14 h-9 text-sm px-1 justify-center [&>svg:last-child]:hidden"
                />
              </div>
              <Button
                variant="outline"
                size="icon"
                aria-label={`Increase quantity of ${title}`}
                className="h-9 w-9"
                onClick={handleIncrement}
                disabled={isOutOfStock || isLoading || !canIncrement}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          ) : (
            /* Add to Cart Button */
            <Button
              size="sm"
              className={`w-full transition-all ${!isOutOfStock && isPickupOnly ? pickupOnlyButtonClasses : ""}`}
              disabled={isOutOfStock || isPickupOnly || isLoading}
              onClick={(e) => {
                e.preventDefault();
                onAddToCart?.(id);
              }}
            >
              {isLoading ? (
                <SpinnerGap className="mr-0.5 h-4 w-4 animate-spin" />
              ) : isPickupOnly ? (
                <MapPin className="mr-0.5 h-4 w-4" />
              ) : (
                <ShoppingCart className="mr-0.5 h-4 w-4" />
              )}
              {isOutOfStock ? "Out of Stock" : isPickupOnly ? "Pickup Only" : "Add to Cart"}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export const ProductCard = memo(ProductCardComponent);
