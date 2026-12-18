# Quick Reorder

## Overview

Enable customers to quickly reorder products from their order history. Provide one-click reorder for entire orders or individual line items, adding products directly to the cart.

## Business Value

- Dramatically reduces friction for repeat purchases
- Increases order frequency for consumable/recurring products
- Essential for B2B customers with regular orders
- Improves customer retention and lifetime value

## User Stories

1. As a customer, I want to reorder an entire past order with one click
2. As a customer, I want to reorder specific items from a past order
3. As a customer, I want to adjust quantities before reordering
4. As a customer, I want to see if any items are unavailable or prices changed
5. As a customer, I want to reorder from the order detail page
6. As a customer, I want to reorder from the order history list

## Acceptance Criteria

- [ ] "Reorder" button appears on each order in order history
- [ ] "Reorder" button on order detail page
- [ ] Clicking reorder adds all available items to cart
- [ ] Modal shows preview of items being added with current prices
- [ ] Unavailable items clearly indicated (out of stock, discontinued)
- [ ] Price change warnings shown (if item price differs from original order)
- [ ] Quantity can be adjusted in preview before adding
- [ ] Partial reorder: select specific items from order
- [ ] Success confirmation with cart totals
- [ ] Error handling for failed additions

---

# AI Agent Implementation Guide

## Architecture

### Reorder Flow

1. User clicks "Reorder" on an order
2. System fetches current product data for all line items
3. Modal displays items with current availability and pricing
4. User confirms (optionally adjusts quantities or removes items)
5. System adds items to cart via batch operation
6. Success message with link to cart

### Data Validation

Before adding to cart, validate each item:
- Product still exists
- Product is in stock (or backordering is allowed)
- Quantity is available
- Price may have changed (informational)

## File Locations

### New Files to Create

| File | Purpose |
|------|---------|
| `app/components/features/reorder/reorder-button.tsx` | Trigger button for reorder flow |
| `app/components/features/reorder/reorder-modal.tsx` | Preview and confirmation modal |
| `app/components/features/reorder/reorder-item.tsx` | Individual item row in modal |
| `app/lib/hooks/useReorder.ts` | Hook managing reorder state and actions |
| `app/routes/api.reorder.tsx` | API route for batch add to cart |

### Files to Modify

| File | Changes |
|------|---------|
| `app/routes/orders.tsx` | Add ReorderButton to each order row |
| `app/routes/orders.$id.tsx` | Add ReorderButton to order detail (create if needed) |
| `app/lib/rest/api.server.ts` | Add `addCartItems` (batch add) if the API gains a batch endpoint; else call `addCartItem` per line |

## Types

```typescript
interface ReorderItem {
  originalLineItem: OrderLineItem;
  currentProduct: Product | null; // null if discontinued
  quantity: number;
  originalPrice: number;
  currentPrice: number | null;
  available: boolean;
  availableQuantity: number;
  priceChanged: boolean;
  selected: boolean;
}

interface ReorderPreview {
  orderId: string;
  orderNumber: string;
  items: ReorderItem[];
  availableItemsCount: number;
  unavailableItemsCount: number;
  estimatedTotal: number;
}

interface ReorderResult {
  success: boolean;
  addedItems: number;
  failedItems: Array<{
    productId: string;
    reason: string;
  }>;
  cartId: string;
}
```

## Hook Implementation

```typescript
// app/lib/hooks/useReorder.ts
import { useState, useCallback } from 'react';
import { useCartStore } from '~/lib/stores/cart';

export function useReorder() {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [preview, setPreview] = useState<ReorderPreview | null>(null);
  const addToCart = useCartStore((s) => s.addItem);
  
  const initiateReorder = useCallback(async (orderId: string) => {
    setIsLoading(true);
    setIsOpen(true);
    
    try {
      const response = await fetch(`/api/reorder?orderId=${orderId}`);
      const data = await response.json();
      setPreview(data);
    } catch (error) {
      // Handle error
    } finally {
      setIsLoading(false);
    }
  }, []);
  
  const updateQuantity = useCallback((productId: string, quantity: number) => {
    if (!preview) return;
    
    setPreview({
      ...preview,
      items: preview.items.map((item) =>
        item.currentProduct?.id === productId
          ? { ...item, quantity }
          : item
      ),
    });
  }, [preview]);
  
  const toggleItem = useCallback((productId: string) => {
    if (!preview) return;
    
    setPreview({
      ...preview,
      items: preview.items.map((item) =>
        item.currentProduct?.id === productId
          ? { ...item, selected: !item.selected }
          : item
      ),
    });
  }, [preview]);
  
  const confirmReorder = useCallback(async () => {
    if (!preview) return;
    
    const selectedItems = preview.items.filter(
      (item) => item.selected && item.available
    );
    
    setIsLoading(true);
    
    try {
      const response = await fetch('/api/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: selectedItems.map((item) => ({
            productId: item.currentProduct!.id,
            variantId: item.currentProduct!.variantId,
            quantity: item.quantity,
          })),
        }),
      });
      
      const result = await response.json();
      
      if (result.success) {
        setIsOpen(false);
        // Show success toast
        // Optionally navigate to cart
      }
      
      return result;
    } finally {
      setIsLoading(false);
    }
  }, [preview]);
  
  const close = useCallback(() => {
    setIsOpen(false);
    setPreview(null);
  }, []);
  
  return {
    isOpen,
    isLoading,
    preview,
    initiateReorder,
    updateQuantity,
    toggleItem,
    confirmReorder,
    close,
  };
}
```

## UI Components

### ReorderButton

```tsx
// app/components/features/reorder/reorder-button.tsx
import { ArrowsClockwise } from '@phosphor-icons/react';
import { Button } from '~/components/ui/button';
import { useReorder } from '~/lib/hooks/useReorder';
import { ReorderModal } from './reorder-modal';

interface Props {
  orderId: string;
  variant?: 'default' | 'outline' | 'ghost';
  size?: 'default' | 'sm' | 'lg';
}

export function ReorderButton({ orderId, variant = 'outline', size = 'default' }: Props) {
  const reorder = useReorder();
  
  return (
    <>
      <Button 
        variant={variant} 
        size={size}
        onClick={() => reorder.initiateReorder(orderId)}
      >
        <ArrowsClockwise className="w-4 h-4 mr-2" />
        Reorder
      </Button>
      
      <ReorderModal {...reorder} />
    </>
  );
}
```

### ReorderModal

```tsx
// app/components/features/reorder/reorder-modal.tsx
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '~/components/ui/dialog';
import { Button } from '~/components/ui/button';
import { Checkbox } from '~/components/ui/checkbox';
import { ShoppingCart, Warning, ArrowRight } from '@phosphor-icons/react';
import { ReorderItem } from './reorder-item';
import { formatCurrency } from '~/lib/utils';

interface Props {
  isOpen: boolean;
  isLoading: boolean;
  preview: ReorderPreview | null;
  updateQuantity: (productId: string, quantity: number) => void;
  toggleItem: (productId: string) => void;
  confirmReorder: () => Promise<void>;
  close: () => void;
}

export function ReorderModal({
  isOpen,
  isLoading,
  preview,
  updateQuantity,
  toggleItem,
  confirmReorder,
  close,
}: Props) {
  const selectedItems = preview?.items.filter((i) => i.selected && i.available) || [];
  const total = selectedItems.reduce(
    (sum, item) => sum + (item.currentPrice || 0) * item.quantity,
    0
  );
  
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="font-display">
            Reorder from #{preview?.orderNumber}
          </DialogTitle>
        </DialogHeader>
        
        {isLoading && !preview ? (
          <div className="py-12 text-center">Loading order details...</div>
        ) : (
          <>
            {preview?.unavailableItemsCount > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-center gap-2">
                <Warning className="w-5 h-5 text-amber-600" />
                <span className="text-sm text-amber-800">
                  {preview.unavailableItemsCount} item(s) are no longer available
                </span>
              </div>
            )}
            
            <div className="flex-1 overflow-y-auto divide-y">
              {preview?.items.map((item) => (
                <ReorderItem
                  key={item.currentProduct?.id || item.originalLineItem.id}
                  item={item}
                  onQuantityChange={(qty) => 
                    updateQuantity(item.currentProduct!.id, qty)
                  }
                  onToggle={() => toggleItem(item.currentProduct!.id)}
                />
              ))}
            </div>
            
            <DialogFooter className="border-t pt-4">
              <div className="flex items-center justify-between w-full">
                <div>
                  <span className="text-sm text-muted-foreground">
                    {selectedItems.length} items
                  </span>
                  <span className="ml-4 font-display font-semibold text-lg">
                    {formatCurrency(total)}
                  </span>
                </div>
                
                <div className="flex gap-2">
                  <Button variant="ghost" onClick={close}>
                    Cancel
                  </Button>
                  <Button 
                    onClick={confirmReorder}
                    disabled={selectedItems.length === 0 || isLoading}
                  >
                    <ShoppingCart className="w-4 h-4 mr-2" />
                    Add to Cart
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </div>
              </div>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
```

## API Route

```typescript
// app/routes/api.reorder.tsx
import type { Route } from './+types/api.reorder';
import { createApiClient, getSalesOrder, addCartItem } from '~/lib/rest/api.server';

// GET: Fetch reorder preview
export async function loader({ request }: Route.LoaderArgs) {
  const api = await createApiClient(request);
  const url = new URL(request.url);
  const orderId = url.searchParams.get('orderId');

  if (!orderId) {
    return Response.json({ error: 'orderId required' }, { status: 400 });
  }

  // Fetch order details: line items carry their variant, with current price and stock
  const { data } = await getSalesOrder(api, { id: orderId });
  const order = data?.salesOrder;
  const lineItems = order?.lineItems?.nodes ?? [];
  const products = lineItems.map((li) => li.variant).filter(Boolean);
  
  // Build preview with availability and price comparison
  const items = lineItems.map((lineItem) => {
    const currentProduct = products.find((p) => p.id === lineItem.variant?.id);
    
    return {
      originalLineItem: lineItem,
      currentProduct,
      quantity: lineItem.quantity,
      originalPrice: lineItem.unitPrice,
      currentPrice: currentProduct?.price || null,
      available: currentProduct?.inStock && currentProduct?.quantity >= lineItem.quantity,
      availableQuantity: currentProduct?.quantity || 0,
      priceChanged: currentProduct && currentProduct.price !== lineItem.unitPrice,
      selected: currentProduct?.inStock || false,
    };
  });
  
  return Response.json({
    orderId,
    orderNumber: order?.formattedNumber,
    items,
    availableItemsCount: items.filter((i) => i.available).length,
    unavailableItemsCount: items.filter((i) => !i.available).length,
    estimatedTotal: items
      .filter((i) => i.available && i.selected)
      .reduce((sum, i) => sum + (i.currentPrice || 0) * i.quantity, 0),
  });
}

// POST: Execute reorder (add items to cart)
export async function action({ request }: Route.ActionArgs) {
  const api = await createApiClient(request);
  const { items } = await request.json();

  // Add each line (POST /cart/items); a batch endpoint would make this one call
  const results = await Promise.all(
    items.map((i) => addCartItem(api, { variantId: i.variantId, quantity: i.quantity }))
  );
  const failed = items.filter((_, n) => results[n].error);

  if (failed.length === 0) {
    return Response.json({
      success: true,
      addedItems: items.length,
      failedItems: [],
    });
  } else {
    return Response.json({
      success: false,
      addedItems: items.length - failed.length,
      failedItems: failed.map((i) => ({
        productId: i.productId,
        reason: 'Failed to add to cart',
      })),
    }, { status: 500 });
  }
}
```

## Edge Cases

1. **All items unavailable** - Show message, disable confirm button
2. **Partial availability** - Pre-deselect unavailable items, allow proceeding with available
3. **Cart already has items** - Add to existing cart, don't replace
4. **Duplicate products** - Increase quantity if already in cart
5. **Quantity exceeds stock** - Reduce to available quantity, warn user
6. **Price increased significantly** - Prominent warning with % change
7. **Order from different account** - B2B sub-accounts may need permission check

## Testing Checklist

- [ ] Reorder button appears on order history
- [ ] Reorder button appears on order detail
- [ ] Modal shows loading state while fetching
- [ ] All items displayed with current pricing
- [ ] Unavailable items clearly marked
- [ ] Price changes shown with comparison
- [ ] Quantity can be adjusted
- [ ] Items can be deselected
- [ ] Total updates dynamically
- [ ] Confirm adds items to cart
- [ ] Success message shown
- [ ] Cart reflects added items
- [ ] Works with existing cart items
- [ ] Error states handled gracefully
