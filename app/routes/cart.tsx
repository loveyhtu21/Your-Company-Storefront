import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useRevalidator, useLocation } from "react-router";
import type { Route } from "./+types/cart";
import { MainLayout } from "~/components/layout";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Separator } from "~/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";

// Navigation state for product detail links
const CART_PRODUCT_LINK_STATE = { from: 'cart' as const };
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  ShoppingCart,
  ArrowRight,
  Package,
  Trash,
  Minus,
  Plus,
  SpinnerGap,
  Warning,
  MapPin,
  FloppyDisk,
} from "@phosphor-icons/react";
import { Badge } from "~/components/ui/badge";
import { getBrandLogoUrl, getBrandStoreName } from "~/lib/brand";
import { useCartStore } from "~/lib/stores";
import { useCartActions } from "~/lib/hooks";
import { apiFetch } from "~/lib/api-client";
import { cn, meaningfulOptions } from "~/lib/utils";
import { toast } from "sonner";
import { FulfillmentSelector } from "~/components/features";
import type { CartItem, Address, Location, FulfillmentType } from "~/lib/types";
import { buildProductPath } from "~/lib/slug";
import { getBrandName } from "~/lib/seo/brand";
import { createApiClient, getAccount, getMe } from "~/lib/rest/api.server";
import { emptyBody, type JsonBody } from "~/lib/json";
import { getTokenFromSession } from "~/lib/session.server";

export function meta({ matches }: Route.MetaArgs) {
  const brand = getBrandName(matches);
  return [
    { title: `Cart | ${brand}` },
    { name: "description", content: "Your shopping cart" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

// No dummy data - everything is fetched dynamically from the API

export async function loader({ request }: Route.LoaderArgs) {
  const token = await getTokenFromSession(request);
  const client = await createApiClient(request);

  try {
    // Fetch both account and user data
    const [accountResponse, userResponse] = await Promise.all([
      getAccount(client),
      getMe(client).catch(() => ({ data: null, error: null })),
    ]);

    const criticalError = accountResponse.error || userResponse.error;
    const accountData = accountResponse.data;
    const userData = userResponse.data;

    // Extract pickup locations from account (skipping empty entries)
    const locations = (accountData?.locations || []).filter((loc: any) => loc != null);

    // Find primary pickup location (storefront_main_location or first enabled for online store)
    const pickupLocation = locations.find((loc: any) => loc.pickUpCartEnabled !== false) || locations[0] || null;

    // Extract shipping addresses from customer data (only if user is logged in)
    const shippingAddresses = userData?.customer?.addresses || [];

    return {
      account: {
        name: getBrandStoreName(),
        logoUrl: getBrandLogoUrl(),
      },
      shippingEnabled: accountData?.shippingEnabled ?? true,
      pickupLocation,
      shippingAddresses,
      isAuthenticated: !!token,
      apiError: criticalError || undefined,
    };
  } catch (error) {
    console.error("Cart loader error:", error);
    // Return empty data on error - no dummy fallbacks
    return {
      account: null,
      shippingEnabled: true,
      pickupLocation: null,
      shippingAddresses: [],
      isAuthenticated: false,
    };
  }
}

// The outline variant's hover is a few percent of white, which is almost
// invisible on the dark card. Tint the quantity steppers with the primary
// colour instead so the hover target is unmistakable in both themes.
const quantityButtonClasses =
  "h-9 w-9 hover:border-primary/50 hover:bg-primary/10 hover:text-primary dark:hover:border-primary/50 dark:hover:bg-primary/15 dark:hover:text-primary";

// A bare glyph, floated into the top right corner of the text column.
//
// Floated rather than placed in a flex row beside the text: a flex sibling
// reserves its width down the whole column, so every line of a long product
// name stopped short of the card's right edge. A float only displaces the
// lines it actually sits beside, and the rest of the name runs the full width
// underneath it.
//
// No border, background or shadow: the box cost width the name wanted, and the
// glyph alone is unambiguous in the corner of a cart row. The ghost variant
// hovers to the brand accent, which would put a red glyph on a yellow wash, so
// the hover is tinted with the destructive colour instead.
const removeButtonClasses =
  "float-right ml-2 h-7 w-7 text-muted-foreground " +
  "hover:bg-destructive/10 hover:text-destructive " +
  "dark:hover:bg-destructive/10 dark:hover:text-destructive";

export default function Cart({ loaderData }: Route.ComponentProps) {
  const { account, shippingEnabled, pickupLocation, shippingAddresses: loaderShippingAddresses, isAuthenticated } = loaderData;
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const [isNavigatingToCheckout, setIsNavigatingToCheckout] = useState(false);
  
  // Local state for shipping addresses to support optimistic updates
  const [shippingAddresses, setShippingAddresses] = useState<Address[]>(loaderShippingAddresses || []);
  
  // Sync with loader data when it changes (e.g., after revalidation)
  useEffect(() => {
    setShippingAddresses(loaderShippingAddresses || []);
  }, [loaderShippingAddresses]);
  const {
    totalItems,
    subtotal,
    isEmpty,
    isLoading: isCartLoading,
    fulfillmentType,
    selectedShippingAddressId,
    setFulfillmentType,
    setSelectedLocationId,
    setSelectedShippingAddressId,
  } = useCartStore();
  const { items, updateItemQuantity, removeItem, clearCart, clearCartItems, isItemLoading } = useCartActions();
  const [isSavingDraft, setIsSavingDraft] = useState(false);

  // Save the current cart as a draft sales order ("Quote") that the user can
  // come back to and complete later. Same endpoint and intent as the checkout
  // page's previous behavior — moved here so users can save without having
  // to start the checkout flow first.
  const handleSaveAsDraft = async () => {
    setIsSavingDraft(true);
    try {
      const response = await apiFetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ intent: "requestQuote" }),
      });

      if (!response.ok) {
        const error = await response.json<JsonBody>().catch(emptyBody);
        throw new Error(error.error || "Failed to save draft");
      }

      const data = await response.json<JsonBody>();
      const draftNumber = data.salesOrder?.formattedNumber;

      clearCartItems();

      toast.success("Draft saved", {
        description: draftNumber ? `Quote ${draftNumber}` : undefined,
      });
      navigate("/orders?tab=quotes");
    } catch (error: any) {
      console.error("Failed to save draft:", error);
      toast.error("Failed to save draft", {
        description: error?.message,
      });
    } finally {
      setIsSavingDraft(false);
    }
  };

  // Force fulfillment type to pickup when shipping is disabled for this account
  useEffect(() => {
    if (!shippingEnabled && fulfillmentType === "ship") {
      setFulfillmentType("pick_up");
    }
  }, [shippingEnabled, fulfillmentType, setFulfillmentType]);

  // Track unshippable items highlight (shown when attempting to switch to shipping)
  const [showUnshippableHighlight, setShowUnshippableHighlight] = useState(false);

  const unshippableItems = useMemo(
    () => items.filter((item) => item.canBeShipped === false && item.availability !== 'out_of_stock'),
    [items]
  );

  const handleFulfillmentTypeChange = useCallback((type: FulfillmentType) => {
    // Prevent switching to shipping mode when unshippable items exist
    if (type === "ship" && unshippableItems.length > 0) {
      const count = unshippableItems.length;
      const suffix = count > 1 ? "s" : "";
      toast.error(`${count} item${suffix} cannot be shipped`, {
        description: `Please remove ${count === 1 ? "this item" : "these items"} from your cart to continue with shipping.`,
        duration: 5000,
      });
      // Show highlight on unshippable items (persists until items are removed)
      setShowUnshippableHighlight(true);
      // Prevent mode switch
      return;
    }
    
    // Clear highlight when switching to pickup or when no unshippable items
    if (type === "pick_up") {
      setShowUnshippableHighlight(false);
    }
    
    setFulfillmentType(type);
    if (type === "pick_up" && pickupLocation) {
      setSelectedLocationId(pickupLocation.id || null);
    } else if (type === "ship") {
      setSelectedLocationId(null);
    }
  }, [unshippableItems, setFulfillmentType, pickupLocation, setSelectedLocationId]);

  // Clear highlight when all unshippable items are removed
  useEffect(() => {
    if (unshippableItems.length === 0) {
      setShowUnshippableHighlight(false);
    }
  }, [unshippableItems]);

  // Refetch addresses after adding new one
  const refetchAddresses = () => {
    revalidator.revalidate();
  };

  // Handle newly created address — optimistically inject into addresses list
  // and select it immediately for a responsive UX
  const handleAddressCreated = (newAddress: Address) => {
    if (newAddress.id) {
      // Optimistically add the new address to the list
      setShippingAddresses((prev) => {
        const alreadyExists = prev.some((a) => a.id === newAddress.id);
        if (alreadyExists) return prev;
        return [...prev, newAddress];
      });
      // Select the new address immediately
      setSelectedShippingAddressId(newAddress.id);
    }
    // Still revalidate to ensure we have the latest server state
    refetchAddresses();
  };

  // Find selected shipping address (component handles fallback internally)
  const selectedShippingAddress = shippingAddresses?.find(
    (addr: Address) => addr.id === selectedShippingAddressId
  ) || null;

  const handleUpdateQuantity = (item: CartItem, newQuantity: number) => {
    if (newQuantity <= 0) {
      handleRemoveItem(item);
    } else if (newQuantity > item.stock && item.stock > 0) {
      toast.error("Not enough stock", {
        description: `Only ${item.stock} available`,
      });
    } else {
      updateItemQuantity(item.variantId, newQuantity);
    }
  };

  const handleRemoveItem = async (item: CartItem) => {
    await removeItem(item.variantId);
  };

  // Clearing throws away every line at once and nothing in the UI undoes it,
  // so it asks first rather than acting on the click.
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);

  const handleClearCart = () => {
    setIsConfirmingClear(false);
    clearCart();
    toast.success("Cart cleared", {
      description: "All items have been removed",
    });
  };

  return (
    <MainLayout>
      <div className="mx-auto w-full max-w-7xl px-3 lg:px-4 py-3 lg:py-4">
        {/* Header rhythm copied from the products page: the header's bottom
            margin tracks the container's own padding (3 on phones, 4 from lg),
            so the heading sits the same distance from the first card as the
            page does from the site header. */}
        <div className="mb-3 flex flex-col gap-2 lg:mb-4 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          {/* Left: title, then the count with Clear cart beside it.
              w-fit so the block is only as wide as its own content and never
              reaches across the row, and one control instead of the pair that
              used to be rendered twice, once per breakpoint. */}
          <div className="w-fit">
            <h1 className="lg:text-2xl text-xl font-semibold tracking-tight">Your Cart</h1>
            <div className="flex items-center gap-1 text-sm text-muted-foreground">
              <span>
                {totalItems} {totalItems === 1 ? "item" : "items"}
              </span>
              {!isEmpty && (
                // Sized down to the count it follows: clearing a cart is rare
                // and destructive, so it reads as a link beside the number it
                // empties rather than as a button competing with the title.
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsConfirmingClear(true)}
                  className="h-auto gap-1 p-1 text-sm font-normal text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear cart
                </Button>
              )}
            </div>
          </div>

          {/* Right: Fulfillment Selector */}
          {!isEmpty && (
            <>
              {/* Inline Fulfillment Selector */}
              {/* p-2.5, same compact box as the products page selector.
                  Its width is the Order Summary column's width, worked out the
                  same way the grid below does it: the row and the grid share a
                  container, the grid is three columns with a 1rem gap at lg, so
                  one column is (100% - 2rem) / 3. Tying it to the formula keeps
                  the two boxes flush at every width instead of only at one. */}
              <div className="w-full lg:w-[calc((100%-2rem)/3)] p-2.5 rounded-lg border border-border bg-card backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-200">
                <FulfillmentSelector
                  fulfillmentType={fulfillmentType}
                  onFulfillmentTypeChange={handleFulfillmentTypeChange}
                  pickupLocation={pickupLocation}
                  selectedShippingAddress={selectedShippingAddress}
                  shippingAddresses={shippingAddresses}
                  onShippingAddressChange={(addressId: string) => {
                    setSelectedShippingAddressId(addressId);
                  }}
                  isAuthenticated={isAuthenticated}
                  showAddAddress={isAuthenticated}
                  refetchAddresses={refetchAddresses}
                  onAddressCreated={handleAddressCreated}
                  shippingEnabled={shippingEnabled}
                />
              </div>
            </>
          )}
        </div>

        {isCartLoading ? (
          <Card className="border-border bg-card">
            <CardContent className="flex flex-col items-center justify-center py-6">
              <div className="rounded-full bg-primary/10 p-6 mb-6">
                <SpinnerGap className="h-12 w-12 text-primary animate-spin" />
              </div>
              <h2 className="text-xl font-medium mb-2">
                Loading your cart...
              </h2>
              {/* mt-0: see the empty-cart copy below — app.css's global p
                  margin otherwise overrides the heading's own mb-2. */}
              <p className="mt-0 text-muted-foreground text-center max-w-md">
                Please wait while we fetch your cart items.
              </p>
            </CardContent>
          </Card>
        ) : isEmpty ? (
          <Card className="border-border bg-card">
            <CardContent className="flex flex-col items-center justify-center py-6">
              <div className="rounded-full bg-muted p-6 mb-6">
                <ShoppingCart className="h-12 w-12 text-muted-foreground" />
              </div>
              <h2 className="text-xl font-medium mb-2">
                Your cart is empty
              </h2>
              {/* mt-0 cancels app.css's 24px top margin on a non-first-child
                  p, which was overriding the h2's mb-2 and pushing this copy
                  32px from its heading. Matches the orders empty states. */}
              <p className="mt-0 text-muted-foreground text-center max-w-md mb-6">
                Looks like you haven't added any products to your cart yet.
                Start shopping to fill it up!
              </p>
              <Button asChild>
                <Link to="/products">
                  Browse Products
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          /* Below lg the two columns stack, so gap-3 is the space between the
             item list and the summary and it sits directly opposite the
             header's mb-3. lg:gap-4 is the side-by-side column gap. */
          <div className="grid gap-3 lg:gap-4 lg:grid-cols-3">
            {/* Cart Items */}
            <div className="lg:col-span-2 space-y-3 lg:space-y-4">
              {items.map((item) => {
                const loading = isItemLoading(item.variantId);
                const isUnshippable = item.canBeShipped === false && item.availability !== 'out_of_stock';
                // Show "Pickup Only" badge when in shipping mode with unshippable items
                const isPickupOnly = (showUnshippableHighlight && isUnshippable) || (fulfillmentType === "ship" && isUnshippable);
                const isHighlighted = showUnshippableHighlight && isUnshippable;
                const itemOptions = meaningfulOptions(item.options, item.sku);
                return (
                  <Card
                    key={item.variantId}
                    className={`border-border bg-card overflow-hidden transition-all duration-300 py-4 ${loading ? 'opacity-70' : ''} ${isHighlighted ? 'ring-2 ring-yellow-500 border-yellow-500 bg-yellow-500/5' : ''}`}
                  >
                    <CardContent className="p-0">
                      <div className="px-4">
                        <div className="flex gap-4">
                          {/* Product Image */}
                          <Link
                            to={buildProductPath(item.variantId, item.name, item.options)}
                            state={CART_PRODUCT_LINK_STATE}
                            className="shrink-0"
                          >
                            <div className="h-24 w-24 rounded-lg bg-muted flex items-center justify-center overflow-hidden relative">
                              {item.imageUrl ? (
                                // object-contain inside a padded plate: product
                                // shots ship on white, and object-cover makes
                                // each row a hard white block on a dark card.
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  className="h-full w-full object-contain p-1.5"
                                />
                              ) : (
                                <Package className="h-8 w-8 text-muted-foreground" />
                              )}
                              {/* Loading overlay */}
                              {loading && (
                                <div className="absolute inset-0 bg-background/50 flex items-center justify-center">
                                  <SpinnerGap className="h-6 w-6 animate-spin text-primary" />
                                </div>
                              )}
                            </div>
                          </Link>

                          {/* Product Info. A column at least as tall as the
                              image, with the action row pushed to its bottom by
                              mt-auto: an optional line (variant options, a
                              badge) then grows the card upward instead of
                              sliding the stepper and total to a different place
                              on every row. */}
                          <div className="flex min-h-24 flex-1 min-w-0 flex-col">
                            <div className="min-w-0">
                              <div className="min-w-0">
                                {/* First in the source so the lines beside it
                                    wrap around it. */}
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Remove ${item.name} from cart`}
                                  className={removeButtonClasses}
                                  onClick={() => handleRemoveItem(item)}
                                  disabled={loading}
                                >
                                  {/* Bold weight: the regular stroke is thin
                                      enough that antialiasing washes the red out
                                      against the dark card. */}
                                  <Trash className="h-[1.15rem] w-[1.15rem]" weight="bold" aria-hidden="true" />
                                </Button>
                                {/* mt-0: the floated button above makes this
                                    a non-first-child, and app.css gives any such
                                    paragraph a 24px top margin. */}
                                <p className="mt-0 text-xs font-mono text-muted-foreground">
                                  {item.sku}
                                </p>
                                <Link to={buildProductPath(item.variantId, item.name, item.options)} state={CART_PRODUCT_LINK_STATE}>
                                  {/* No line clamp: clamping uses -webkit-box,
                                      which ignores the floated button and runs
                                      the text under it. The name wraps instead,
                                      which is also what lets it use the full
                                      width once it is past the button. */}
                                  <h3 className="font-medium lg:text-lg text-base hover:text-primary transition-colors">
                                    {item.name}
                                  </h3>
                                </Link>
                                {itemOptions.length > 0 && (
                                  <p className="text-xs text-muted-foreground mt-0">
                                    {itemOptions.join(" / ")}
                                  </p>
                                )}
                                {/* Low Stock Badge */}
                                {item.availability === 'low_stock' && !isPickupOnly && (
                                  <Badge 
                                    variant="outline" 
                                    className="mt-2 w-fit border-amber-600/25 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300"
                                  >
                                    <Warning className="mr-1 h-3 w-3" />
                                    Low Stock
                                  </Badge>
                                )}
                                {/* Inline alert for unshippable items when shipping mode */}
                                {isPickupOnly && (
                                  <Badge 
                                    variant="outline" 
                                    className="mt-2 w-fit border-destructive bg-destructive/10 text-destructive"
                                  >
                                    <MapPin className="mr-1 h-3 w-3" />
                                    Pickup Only
                                  </Badge>
                                )}
                              </div>
                            </div>
                            {/* Quantity and total on one row, anchored to the
                                bottom of the column. Watch the unit price on
                                narrow viewports: this row shares the width left
                                beside the 96px image, and "$x each" is the first
                                thing to wrap if the stepper or total grows. */}
                            <div className="mt-auto flex items-center justify-between gap-3 pt-2">
                              {/* Quantity Controls with Dropdown */}
                              <div className="flex items-center gap-2">
                                <Button
                                  variant="outline"
                                  size="icon"
                                  aria-label={`Decrease quantity of ${item.name}`}
                                  className={quantityButtonClasses}
                                  onClick={() =>
                                    handleUpdateQuantity(item, item.quantity - 1)
                                  }
                                  disabled={loading}
                                >
                                  <Minus className="h-3 w-3" aria-hidden="true" />
                                </Button>
                                <div className={`relative ${loading ? 'opacity-60' : ''}`}>
                                  <Select
                                    value={item.quantity.toString()}
                                    onValueChange={(value) =>
                                      handleUpdateQuantity(item, parseInt(value))
                                    }
                                  >
                                    <SelectTrigger
                                      aria-label={`Quantity for ${item.name}`}
                                      className="w-16 h-9 text-center text-sm px-2 justify-center [&>svg]:hidden"
                                    >
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {/* Generate stock list from 1 to item.stock (same as old Ionic project) */}
                                      {Array.from(Array(item.stock > 0 ? item.stock : 99).keys())
                                        .map((i) => i + 1)
                                        .map((qty) => (
                                          <SelectItem key={qty} value={qty.toString()}>
                                            {qty}
                                          </SelectItem>
                                        ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                                <Button
                                  variant="outline"
                                  size="icon"
                                  aria-label={`Increase quantity of ${item.name}`}
                                  className={quantityButtonClasses}
                                  onClick={() =>
                                    handleUpdateQuantity(item, item.quantity + 1)
                                  }
                                  disabled={
                                    loading || (item.stock > 0 && item.quantity >= item.stock)
                                  }
                                >
                                  <Plus className="h-3 w-3" aria-hidden="true" />
                                </Button>
                              </div>

                              {/* Item total, with the unit price tight beneath
                                  it. leading-tight on both: the default line
                                  boxes left the pair floating apart, and the
                                  gap between them has to read the same on
                                  every row that shows one. */}
                              <div className="text-right">
                                <p className="text-base font-bold leading-tight text-foreground">
                                  ${(item.price * item.quantity).toFixed(2)}
                                </p>
                                {item.quantity > 1 && (
                                  // mt-0.5 replaces the global p margin, which
                                  // puts 24px between a paragraph and the one
                                  // before it and pushed the unit price away
                                  // from the total it explains.
                                  <p className="mt-0.5 text-xs leading-tight text-muted-foreground">
                                    ${item.price.toFixed(2)} each
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {/* Right Column: Order Summary */}
            <div className="lg:col-span-1 space-y-4">
              {/* Order Summary Card */}
              <Card className="border-border bg-card sticky top-24 py-4">
                {/* Horizontal padding only: the Card's py-4 already supplies
                    the vertical inset, so a p-4 here would double it. */}
                <CardContent className="px-4">
                  <h2 className="text-base font-medium mb-4">
                    Order Summary
                  </h2>

                  <div className="space-y-3 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Subtotal ({totalItems} items)
                      </span>
                      <span>${subtotal.toFixed(2)}</span>
                    </div>
                    {fulfillmentType !== "pick_up" && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Shipping</span>
                        <span className="text-muted-foreground">
                          Calculated at checkout
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Tax</span>
                      <span className="text-muted-foreground">
                        Calculated at checkout
                      </span>
                    </div>
                  </div>

                  <Separator className="my-4" />

                  <div className="flex justify-between font-bold text-base">
                    <span>Estimated Total</span>
                    <span className="text-foreground">${subtotal.toFixed(2)}</span>
                  </div>

                  {/*
                    Cart actions:
                    - Authenticated: Proceed to Checkout (3/4 width) + Save as
                      Draft (1/4 width) side-by-side on sm+ screens, stacked
                      on mobile.
                    - Unauthenticated: Proceed to Checkout takes full width
                      (Save as Draft is hidden because drafts are per-customer).
                  */}
                  {/* mt-4, not mt-6: keeps the gap after Estimated Total on the
                      same 16px rhythm as the heading (mb-4) and separator (my-4). */}
                  <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 mt-4">
                    <Button
                      size="lg"
                      className={cn(
                        "w-full",
                        isAuthenticated && "sm:w-auto sm:flex-[2_1_auto]"
                      )}
                      disabled={isNavigatingToCheckout}
                      onClick={() => {
                        if (fulfillmentType === "ship" && unshippableItems.length > 0) {
                          const count = unshippableItems.length;
                          const suffix = count > 1 ? "s" : "";
                          toast.error(`${count} item${suffix} cannot be shipped`, {
                            description: `Please remove ${count === 1 ? "this item" : "these items"} from your cart to continue with shipping.`,
                            duration: 5000,
                          });
                          // Show highlight on unshippable items (persists until items are removed)
                          setShowUnshippableHighlight(true);
                          // Don't navigate to checkout - user needs to fix the issue first
                          return;
                        }
                        setIsNavigatingToCheckout(true);
                        navigate("/checkout");
                      }}
                    >
                      {isNavigatingToCheckout ? (
                        <>
                          <SpinnerGap className="mr-2 h-4 w-4 animate-spin" />
                          Loading Checkout...
                        </>
                      ) : (
                        <>
                          Proceed to Checkout
                          <ArrowRight className="ml-2 h-4 w-4" />
                        </>
                      )}
                    </Button>

                    {isAuthenticated && (
                      <Button
                        size="lg"
                        variant="outline"
                        className="w-full sm:w-auto sm:flex-[1_0_auto]"
                        onClick={handleSaveAsDraft}
                        disabled={isSavingDraft || isNavigatingToCheckout}
                      >
                        {isSavingDraft ? (
                          <>
                            <SpinnerGap className="mr-2 h-4 w-4 animate-spin" />
                            Saving...
                          </>
                        ) : (
                          <>
                            <FloppyDisk className="mr-2 h-4 w-4" />
                            Save as Draft
                          </>
                        )}
                      </Button>
                    )}
                  </div>

                  <Button
                    variant="outline"
                    className="w-full mt-3"
                    asChild
                  >
                    <Link to="/products">Continue Shopping</Link>
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>

      {/* Clearing removes every line at once and nothing in the UI puts them
          back, so the click opens this rather than doing it. Cancel is the
          default focus, and the destructive action names what it will do. */}
      <Dialog open={isConfirmingClear} onOpenChange={setIsConfirmingClear}>
        <DialogContent className="sm:max-w-md p-4 lg:p-6">
          <DialogHeader>
            <DialogTitle>Clear your cart?</DialogTitle>
            <DialogDescription className="mt-0">
              This removes {totalItems} {totalItems === 1 ? "item" : "items"} from
              your cart. You will need to add them again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-3 sm:gap-3">
            <Button variant="outline" onClick={() => setIsConfirmingClear(false)}>
              Keep items
            </Button>
            <Button
              variant="destructive"
              onClick={handleClearCart}
            >
              <Trash className="mr-2 h-4 w-4" weight="bold" aria-hidden="true" />
              Clear cart
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
