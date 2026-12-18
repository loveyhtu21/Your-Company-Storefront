# Purchase History Indicators

## Overview

Display personalized purchase history information on product cards and detail pages while customers browse or search. Show reorder frequency, last order date, and quick links to previous orders.

## Business Value

- Increases reorder rates by reminding customers of products they've bought before
- Builds trust through personalized shopping experience
- Reduces decision fatigue for repeat customers
- Provides quick access to order history for reference

## User Stories

1. As a customer, I want to see how many times I've ordered a product so I can identify my favorites
2. As a customer, I want to know when I last ordered a product to gauge if I need to reorder
3. As a customer, I want to quickly view the order that included this product
4. As a customer, I want these indicators to be subtle but noticeable

## Example Display Formats

- "You ordered this 10× in the last 6 months"
- "Last ordered: Jan 7, 2026 (qty: 2)"
- "Purchased 2 times • Last: Jan 7, 2026 | View order →"
- Small badge: "🔄 Reordered 5×"

## Acceptance Criteria

- [ ] Purchase history badge appears on product cards for previously ordered products
- [ ] Product detail page shows expanded purchase history section
- [ ] Information includes: total order count, last order date, last quantity
- [ ] "View order" link navigates to the specific order in history
- [ ] Data refreshes appropriately (not stale)
- [ ] Only visible to authenticated users
- [ ] Does not slow down product browsing (lazy load or prefetch)
- [ ] Gracefully hidden when no purchase history exists

---

# AI Agent Implementation Guide

## Architecture

### Data Requirements

The feature requires access to order history data keyed by product ID. This should be fetched efficiently to avoid N+1 queries when displaying product grids.

```typescript
interface ProductPurchaseHistory {
  productId: string;
  totalOrders: number;
  totalQuantity: number;
  lastOrderedAt: Date;
  lastQuantity: number;
  lastOrderId: string;
  // Optional: frequency metrics
  ordersLast30Days?: number;
  ordersLast6Months?: number;
}

interface PurchaseHistoryMap {
  [productId: string]: ProductPurchaseHistory;
}
```

### Fetch Strategy

**Option A: Batch Prefetch (Recommended)**
- Fetch purchase history for all visible product IDs in one query
- Cache in Zustand store
- Refresh on page navigation or after order completion

**Option B: Individual Lazy Load**
- Fetch per product on viewport intersection
- Higher latency, more requests, but simpler

## File Locations

### New Files to Create

| File | Purpose |
|------|---------|
| `app/lib/stores/purchase-history.ts` | Zustand store for purchase history cache |
| `app/lib/rest/api.server.ts` | `getPurchaseHistory(api, { productIds })` for the batch fetch |
| `app/components/features/purchase-history-badge.tsx` | Badge component for product cards |
| `app/components/features/purchase-history-detail.tsx` | Expanded view for product pages |
| `app/lib/hooks/usePurchaseHistory.ts` | Hook for fetching/accessing history |

### Files to Modify

| File | Changes |
|------|---------|
| `app/components/features/product-card.tsx` | Add PurchaseHistoryBadge |
| `app/routes/products.$id.tsx` | Add PurchaseHistoryDetail section |
| `app/routes/products.tsx` | Prefetch history for visible products |

## Zustand Store

```typescript
// app/lib/stores/purchase-history.ts
import { create } from 'zustand';

interface PurchaseHistoryState {
  history: PurchaseHistoryMap;
  isLoading: boolean;
  lastFetched: Date | null;
  
  // Actions
  fetchForProducts: (productIds: string[]) => Promise<void>;
  getForProduct: (productId: string) => ProductPurchaseHistory | null;
  invalidate: () => void;
}

export const usePurchaseHistoryStore = create<PurchaseHistoryState>((set, get) => ({
  history: {},
  isLoading: false,
  lastFetched: null,
  
  fetchForProducts: async (productIds) => {
    // Skip if already cached and fresh
    const cached = get().history;
    const uncached = productIds.filter(id => !cached[id]);
    
    if (uncached.length === 0) return;
    
    set({ isLoading: true });
    
    try {
      const result = await fetchPurchaseHistory(uncached);
      set((state) => ({
        history: { ...state.history, ...result },
        isLoading: false,
        lastFetched: new Date(),
      }));
    } catch (error) {
      set({ isLoading: false });
    }
  },
  
  getForProduct: (productId) => get().history[productId] || null,
  
  invalidate: () => set({ history: {}, lastFetched: null }),
}));
```

## API Endpoint (backend work)

`GET /me/purchase-history?product_ids[]=…` (new), wrapped by `getPurchaseHistory` in
`app/lib/rest/api.server.ts`. One entry per product:

```json
{
  "data": [
    {
      "product_id": "…",
      "total_orders": 4,
      "total_quantity": 12,
      "last_ordered_at": "2026-11-24T10:00:00Z",
      "last_quantity": 3,
      "last_order_id": "…",
      "orders_last_6_months": 2
    }
  ]
}
```

## UI Components

### PurchaseHistoryBadge (for product cards)

```tsx
// app/components/features/purchase-history-badge.tsx
import { ArrowsClockwise } from '@phosphor-icons/react';
import { usePurchaseHistoryStore } from '~/lib/stores/purchase-history';

interface Props {
  productId: string;
}

export function PurchaseHistoryBadge({ productId }: Props) {
  const history = usePurchaseHistoryStore((s) => s.getForProduct(productId));
  
  if (!history) return null;
  
  const { totalOrders, ordersLast6Months } = history;
  
  return (
    <div className="absolute top-2 left-2 bg-brand-primary/90 text-white 
                    text-xs px-2 py-1 rounded-full flex items-center gap-1">
      <ArrowsClockwise className="w-3 h-3" weight="bold" />
      <span>
        {ordersLast6Months 
          ? `${ordersLast6Months}× in 6mo`
          : `Ordered ${totalOrders}×`}
      </span>
    </div>
  );
}
```

### PurchaseHistoryDetail (for product page)

```tsx
// app/components/features/purchase-history-detail.tsx
import { Package, ArrowRight, CalendarBlank } from '@phosphor-icons/react';
import { Link } from '@remix-run/react';
import { formatDistanceToNow } from 'date-fns';

interface Props {
  productId: string;
}

export function PurchaseHistoryDetail({ productId }: Props) {
  const history = usePurchaseHistoryStore((s) => s.getForProduct(productId));
  
  if (!history) return null;
  
  const { totalOrders, lastOrderedAt, lastQuantity, lastOrderId } = history;
  
  return (
    <div className="bg-muted/50 rounded-lg p-4 mt-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
        <Package className="w-4 h-4" />
        <span>Your purchase history</span>
      </div>
      
      <div className="space-y-1">
        <p className="font-medium">
          Purchased {totalOrders} time{totalOrders !== 1 ? 's' : ''}
        </p>
        
        <p className="text-sm text-muted-foreground flex items-center gap-1">
          <CalendarBlank className="w-4 h-4" />
          Last ordered {formatDistanceToNow(new Date(lastOrderedAt))} ago
          (qty: {lastQuantity})
        </p>
        
        <Link 
          to={`/orders/${lastOrderId}`}
          className="text-sm text-brand-primary hover:underline 
                     inline-flex items-center gap-1"
        >
          View order <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
}
```

## Integration with Product Grid

```tsx
// In products.tsx or product-grid.tsx
import { useEffect } from 'react';
import { usePurchaseHistoryStore } from '~/lib/stores/purchase-history';
import { useAuthStore } from '~/lib/stores/auth';

function ProductGrid({ products }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const fetchForProducts = usePurchaseHistoryStore((s) => s.fetchForProducts);
  
  useEffect(() => {
    if (isAuthenticated && products.length > 0) {
      const productIds = products.map((p) => p.id);
      fetchForProducts(productIds);
    }
  }, [isAuthenticated, products]);
  
  // ... render products
}
```

## Performance Considerations

1. **Batch requests** - Never fetch history one product at a time
2. **Cache aggressively** - History doesn't change often, cache for session
3. **Invalidate after order** - Clear cache when new order is placed
4. **Skeleton loading** - Show subtle skeleton while loading, not spinners
5. **Guest users** - Skip entirely, no API calls for unauthenticated users

## Edge Cases

1. **New user** - No history, components render nothing (graceful empty state)
2. **Product discontinued** - History still valid, link may 404
3. **Variant changes** - Match by product ID, not variant
4. **Large order history** - Backend aggregates, frontend just displays summary
5. **Real-time updates** - Not needed, refresh on navigation is sufficient

## Testing Checklist

- [ ] Badge appears on products user has ordered
- [ ] Badge hidden for products never ordered
- [ ] Badge hidden for unauthenticated users
- [ ] Product detail shows expanded history
- [ ] "View order" link navigates correctly
- [ ] No duplicate API calls on re-render
- [ ] Cache invalidates after placing new order
- [ ] Performance: grid loads quickly (< 100ms for history overlay)
