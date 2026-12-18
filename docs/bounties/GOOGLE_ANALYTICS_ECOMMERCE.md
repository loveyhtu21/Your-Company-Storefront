# Google Analytics 4 E-commerce Tracking

## Overview

Implement GA4 e-commerce tracking to measure the full customer journey from product views to purchases, enabling data-driven optimization of the storefront.

## Current State

- No analytics tracking implemented
- Intercom is used for customer support chat only
- No visibility into conversion funnel or drop-off points

## Implementation

### Environment Variables

```
VITE_GA_MEASUREMENT_ID=G-XXXXXXXXXX
```

### New Files

- `app/lib/analytics.ts` - Analytics utility functions for tracking events

### Files to Modify

- `app/root.tsx` - Add gtag.js script to document head
- `app/routes/products.$id.tsx` - Track `view_item` event
- `app/lib/hooks/useCartActions.ts` - Track `add_to_cart` and `remove_from_cart`
- `app/routes/checkout.tsx` - Track `begin_checkout`, `add_shipping_info`, `add_payment_info`
- `app/routes/stripe.redirect.tsx` - Track `purchase` event on successful payment

### E-commerce Events

| Event | Trigger | Location |
|-------|---------|----------|
| `view_item` | Product detail page load | `products.$id.tsx` |
| `add_to_cart` | Add item to cart | `useCartActions.ts` |
| `remove_from_cart` | Remove item from cart | `useCartActions.ts` |
| `view_cart` | Cart page load | `cart.tsx` |
| `begin_checkout` | Checkout page load | `checkout.tsx` |
| `add_shipping_info` | Address/shipping selected | `checkout.tsx` |
| `add_payment_info` | Payment method selected | `checkout.tsx` |
| `purchase` | Order completed | `stripe.redirect.tsx` |

### Analytics Utility Example

```typescript
// app/lib/analytics.ts
export function trackEvent(eventName: string, params?: Record<string, unknown>) {
  if (typeof window !== 'undefined' && window.gtag) {
    window.gtag('event', eventName, params);
  }
}

export function trackPurchase(orderId: string, total: number, items: CartItem[]) {
  trackEvent('purchase', {
    transaction_id: orderId,
    value: total,
    currency: 'USD',
    items: items.map(item => ({
      item_id: item.sku,
      item_name: item.name,
      price: item.price,
      quantity: item.quantity,
    })),
  });
}
```

## Benefits

- Understand customer journey and conversion funnel
- Identify drop-off points in checkout flow
- Measure marketing campaign effectiveness
- A/B test storefront changes with data
- Integrate with Google Ads for remarketing

## Google Cloud Console Setup

1. Create GA4 property at analytics.google.com
2. Get Measurement ID (G-XXXXXXXXXX)
3. Configure e-commerce settings in GA4 admin

## Status

**Proposed** - Requires GA4 property creation and implementation
