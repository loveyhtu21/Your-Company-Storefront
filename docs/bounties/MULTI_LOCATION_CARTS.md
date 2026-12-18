# Multi-Location Carts

## Overview

Enable customers to maintain separate shopping carts per pickup/fulfillment location. Essential for B2B customers ordering for multiple sites or consumers splitting orders between home delivery and store pickup.

## Business Value

- Supports B2B customers with multiple delivery locations
- Enables split fulfillment (some items pickup, some ship)
- Reduces checkout abandonment from fulfillment conflicts
- Matches real-world purchasing patterns for multi-location businesses

## User Stories

1. As a B2B customer, I want separate carts for each of my company locations
2. As a customer, I want to add items to a specific location's cart
3. As a customer, I want to easily switch between location carts
4. As a customer, I want to see a combined view of all my carts
5. As a customer, I want to checkout one location at a time or all together

## Acceptance Criteria

- [ ] Cart is associated with a fulfillment location
- [ ] Location selector when adding to cart
- [ ] Cart switcher in header showing active cart
- [ ] Badge showing item counts per location
- [ ] Combined cart view option
- [ ] Checkout supports single location or batch
- [ ] Default location remembered for convenience
- [ ] Clear indication of which cart is active

---

# AI Agent Implementation Guide

## Architecture

### Cart Model Extension

```typescript
interface Cart {
  id: string;
  locationId: string | null; // null = shipping cart
  location?: StoreLocation;
  lines: CartLine[];
  subtotal: number;
}

interface MultiCartState {
  carts: Cart[];
  activeCartId: string | null;
  defaultLocationId: string | null;
}
```

### Cart Identification

- Each cart keyed by `locationId`
- `locationId: null` represents the "shipping" cart
- User can have N carts (one per location + one for shipping)

## File Locations

### New Files

| File | Purpose |
|------|---------|
| `app/components/features/cart/cart-switcher.tsx` | Dropdown to switch carts |
| `app/components/features/cart/location-cart-badge.tsx` | Badge per location |
| `app/components/features/cart/multi-cart-view.tsx` | Combined cart display |

### Files to Modify

| File | Changes |
|------|---------|
| `app/lib/stores/cart.ts` | Extend to support multiple carts |
| `app/components/layout/header.tsx` | Add cart switcher |
| `app/routes/cart.tsx` | Support multi-cart view |
| `app/components/features/product-card.tsx` | Location selection on add |

## Zustand Store Extension

```typescript
// Extension to app/lib/stores/cart.ts
interface MultiCartState {
  carts: Map<string | null, Cart>; // locationId → Cart
  activeLocationId: string | null;
  
  // Actions
  getCart: (locationId: string | null) => Cart | null;
  getActiveCart: () => Cart | null;
  setActiveCart: (locationId: string | null) => void;
  addToCart: (productId: string, quantity: number, locationId?: string | null) => void;
  getTotalItemCount: () => number;
  getAllCarts: () => Cart[];
}

// Implementation approach
const useCartStore = create<MultiCartState>((set, get) => ({
  carts: new Map(),
  activeLocationId: null,
  
  getCart: (locationId) => get().carts.get(locationId) || null,
  
  getActiveCart: () => get().carts.get(get().activeLocationId) || null,
  
  setActiveCart: (locationId) => set({ activeLocationId: locationId }),
  
  addToCart: (productId, quantity, locationId) => {
    const targetLocation = locationId ?? get().activeLocationId;
    // Add to specific cart
  },
  
  getTotalItemCount: () => {
    let total = 0;
    get().carts.forEach((cart) => {
      total += cart.lines.reduce((sum, line) => sum + line.quantity, 0);
    });
    return total;
  },
  
  getAllCarts: () => Array.from(get().carts.values()),
}));
```

## UI Components

### CartSwitcher

```tsx
// app/components/features/cart/cart-switcher.tsx
import { ShoppingCart, MapPin, Truck } from '@phosphor-icons/react';
import { Button } from '~/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { useCartStore } from '~/lib/stores/cart';

export function CartSwitcher() {
  const { carts, activeLocationId, setActiveCart, getTotalItemCount } = useCartStore();
  const activeCart = carts.get(activeLocationId);
  
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative">
          <ShoppingCart className="w-5 h-5" />
          {getTotalItemCount() > 0 && (
            <span className="absolute -top-1 -right-1 bg-brand-primary text-white 
                           text-xs rounded-full w-5 h-5 flex items-center justify-center">
              {getTotalItemCount()}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      
      <DropdownMenuContent align="end" className="w-64">
        {Array.from(carts.entries()).map(([locId, cart]) => (
          <DropdownMenuItem
            key={locId || 'shipping'}
            onClick={() => setActiveCart(locId)}
            className={activeLocationId === locId ? 'bg-muted' : ''}
          >
            {locId ? (
              <MapPin className="w-4 h-4 mr-2" />
            ) : (
              <Truck className="w-4 h-4 mr-2" />
            )}
            <span className="flex-1">
              {cart.location?.name || 'Shipping'}
            </span>
            <span className="text-muted-foreground">
              {cart.lines.length} items
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
```

## Checkout Considerations

### Single Location Checkout
- Checkout proceeds with active cart only
- Other carts remain for future checkout

### Batch Checkout
- User selects multiple carts to checkout together
- Creates multiple orders (one per location)
- Single payment for all orders
- Separate fulfillment per location

## Edge Cases

1. **Product unavailable at location** - Show availability per location when adding
2. **Cart merge on login** - Merge guest cart with existing user carts by location
3. **Location removed** - Move items to default or let user reassign
4. **Empty cart cleanup** - Remove carts with 0 items (except active)
5. **Default location** - Remember last used for quick add

## Testing Checklist

- [ ] Can create cart for specific location
- [ ] Can switch between carts
- [ ] Cart badges show correct counts
- [ ] Adding to cart respects location selection
- [ ] Combined view shows all carts
- [ ] Checkout works for single location
- [ ] Checkout works for batch (if implemented)
- [ ] Cart persists across sessions
- [ ] Guest → logged in cart merge works
