# Save for Later

## Overview

Allow customers to save products from their cart for later purchase. Items are removed from the active cart but remain visible as a reminder section when they return to the cart page.

## Business Value

- Reduces cart abandonment by giving customers a middle ground between "buy now" and "remove forever"
- Increases return visits as customers come back to check saved items
- Provides insight into customer purchase intent for future marketing
- Improves UX by decluttering active cart while preserving shopping progress

## User Stories

1. As a customer, I want to save a cart item for later so I can focus on what I'm buying today
2. As a customer, I want to see my saved items when I return to the cart page
3. As a customer, I want to move saved items back to my cart when I'm ready to purchase
4. As a customer, I want to remove saved items I no longer want

## Acceptance Criteria

- [ ] "Save for Later" button appears on each cart line item
- [ ] Clicking saves the item and removes it from active cart totals
- [ ] Saved items persist across sessions (tied to authenticated user or local storage for guests)
- [ ] "Saved for Later" section displays below the active cart
- [ ] Each saved item shows product image, name, price, and quantity
- [ ] "Move to Cart" button returns item to active cart
- [ ] "Remove" button permanently deletes from saved items
- [ ] Saved items show current price (may differ from when saved)
- [ ] Out-of-stock saved items are visually indicated

---

# AI Agent Implementation Guide

## Architecture

### Data Model

```typescript
interface SavedItem {
  id: string;
  productId: string;
  variantId?: string;
  quantity: number;
  savedAt: Date;
  // Denormalized for display (refresh on load)
  productName: string;
  productImage?: string;
  originalPrice: number;
}
```

### Storage Strategy

**Authenticated Users:**
- Store saved items in the backend through new Storefront REST API endpoints
- Sync on login (merge local saved items with server)

**Guest Users:**
- Store in localStorage with key `skutally:saved-items`
- Migrate to backend on account creation/login

## File Locations

### New Files to Create

| File | Purpose |
|------|---------|
| `app/lib/stores/saved-items.ts` | Zustand store for saved items state |
| `app/lib/rest/api.server.ts` | `getSavedItems`, `saveItemForLater`, `removeSavedItem`, `moveSavedItemToCart` |
| `app/components/features/saved-items-section.tsx` | UI component for saved items list |
| `app/routes/api.saved-items.tsx` | API route for saved items operations |

### Files to Modify

| File | Changes |
|------|---------|
| `app/routes/cart.tsx` | Add SavedItemsSection below cart |
| `app/lib/stores/cart.ts` | Add `saveForLater(lineId)` action |
| `app/components/features/cart-line-item.tsx` | Add "Save for Later" button |

## Zustand Store Structure

```typescript
// app/lib/stores/saved-items.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SavedItemsState {
  items: SavedItem[];
  isLoading: boolean;
  
  // Actions
  saveItem: (item: SavedItem) => void;
  removeItem: (id: string) => void;
  moveToCart: (id: string) => void;
  syncWithServer: () => Promise<void>;
  refreshPrices: () => Promise<void>;
}

export const useSavedItemsStore = create<SavedItemsState>()(
  persist(
    (set, get) => ({
      items: [],
      isLoading: false,
      
      saveItem: (item) => {
        set((state) => ({
          items: [...state.items, item]
        }));
        // If authenticated, sync to server
      },
      
      removeItem: (id) => {
        set((state) => ({
          items: state.items.filter((i) => i.id !== id)
        }));
      },
      
      moveToCart: async (id) => {
        const item = get().items.find((i) => i.id === id);
        if (item) {
          // Add to cart via cart store
          // Then remove from saved items
          get().removeItem(id);
        }
      },
      
      syncWithServer: async () => {
        // Fetch from server and merge with local
      },
      
      refreshPrices: async () => {
        // Fetch current prices for all saved products
      },
    }),
    {
      name: 'skutally:saved-items',
    }
  )
);
```

## API Endpoints (backend work)

New Storefront REST API endpoints, each wrapped by a function in `app/lib/rest/api.server.ts`:

| Endpoint | Function | Purpose |
|----------|----------|---------|
| `GET /me/saved-items` | `getSavedItems` | Saved items, each with `id`, `variant_id`, `quantity`, `saved_at` and its variant (`title`, `price`, `main_photo`, `inventory_available`) |
| `POST /me/saved-items` | `saveItemForLater` | Body: `variant_id`, `quantity` |
| `DELETE /me/saved-items/:id` | `removeSavedItem` | Remove one |
| `POST /me/saved-items/:id/move-to-cart` | `moveSavedItemToCart` | Answers the updated cart |

## UI Components

### SavedItemsSection

```tsx
// app/components/features/saved-items-section.tsx
import { Package, ArrowRight, X } from '@phosphor-icons/react';
import { Button } from '~/components/ui/button';
import { useSavedItemsStore } from '~/lib/stores/saved-items';

export function SavedItemsSection() {
  const { items, moveToCart, removeItem } = useSavedItemsStore();
  
  if (items.length === 0) return null;
  
  return (
    <section className="mt-8 border-t pt-8">
      <h2 className="font-display text-xl font-semibold mb-4">
        Saved for Later ({items.length})
      </h2>
      <div className="space-y-4">
        {items.map((item) => (
          <SavedItemCard 
            key={item.id} 
            item={item}
            onMoveToCart={() => moveToCart(item.id)}
            onRemove={() => removeItem(item.id)}
          />
        ))}
      </div>
    </section>
  );
}
```

## Edge Cases

1. **Product no longer exists** - Show "This product is no longer available" with remove option
2. **Price changed** - Show original price struck through with current price
3. **Out of stock** - Disable "Move to Cart", show "Notify when available" option
4. **Quantity exceeds stock** - Adjust quantity when moving to cart, notify user
5. **Guest → Authenticated merge** - Combine local and server items, dedupe by productId

## Testing Checklist

- [ ] Save item from cart, verify removed from cart totals
- [ ] Refresh page, verify saved items persist
- [ ] Move item back to cart, verify added correctly
- [ ] Remove saved item permanently
- [ ] Log out and back in, verify server sync
- [ ] Test as guest with localStorage
- [ ] Test price change display
- [ ] Test out-of-stock behavior
