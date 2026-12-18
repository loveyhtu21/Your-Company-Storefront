# Price Alerts / Back in Stock Notifications

## Overview

Allow customers to subscribe to notifications when products become available again (back in stock) or when prices change. Customers receive email or push notifications when conditions are met.

## Business Value

- Captures demand for out-of-stock products
- Reduces lost sales from stockouts
- Increases return visits when notifications send
- Provides inventory demand signals to merchandising
- Price alerts can drive conversions during sales/promotions

## User Stories

1. As a customer, I want to be notified when an out-of-stock product is available again
2. As a customer, I want to be notified when a product's price drops
3. As a customer, I want to manage my active alerts in one place
4. As a customer, I want to unsubscribe from specific alerts
5. As a customer, I want to choose notification channel (email/push)

## Acceptance Criteria

- [ ] "Notify me when available" button on out-of-stock products
- [ ] "Alert me on price drop" option on product pages
- [ ] One-click signup (auto-fill email for logged-in users)
- [ ] Guest users can enter email address
- [ ] "My Alerts" page showing all active subscriptions
- [ ] Ability to remove/unsubscribe from individual alerts
- [ ] Email sent when product back in stock
- [ ] Email sent when price drops (include new price)
- [ ] Alert auto-expires after trigger or set duration
- [ ] Duplicate alert prevention

---

# AI Agent Implementation Guide

## Architecture

### Alert Types

```typescript
type AlertType = 'back_in_stock' | 'price_drop';

interface ProductAlert {
  id: string;
  productId: string;
  variantId?: string;
  userId?: string; // null for guest alerts
  email: string;
  alertType: AlertType;
  // For price alerts
  originalPrice?: number;
  targetPrice?: number; // Optional: only notify if below this
  createdAt: Date;
  triggeredAt?: Date;
  status: 'active' | 'triggered' | 'expired' | 'unsubscribed';
}
```

### Backend Requirements

This feature requires backend support for:
1. Storing alert subscriptions
2. Monitoring inventory changes
3. Monitoring price changes
4. Sending notification emails
5. Tracking alert status

Frontend handles subscription management; backend handles monitoring and notifications.

## File Locations

### New Files to Create

| File | Purpose |
|------|---------|
| `app/components/features/alerts/notify-button.tsx` | "Notify me" button component |
| `app/components/features/alerts/price-alert-button.tsx` | Price drop alert button |
| `app/components/features/alerts/alert-signup-modal.tsx` | Email capture for guests |
| `app/components/features/alerts/my-alerts-list.tsx` | List of active alerts |
| `app/lib/stores/alerts.ts` | Zustand store for alerts |
| `app/lib/rest/api.server.ts` | `getMyAlerts`, `createProductAlert`, `removeProductAlert` |
| `app/routes/api.alerts.tsx` | API route for alert operations |
| `app/routes/account.alerts.tsx` | "My Alerts" page |

### Files to Modify

| File | Changes |
|------|---------|
| `app/routes/products.$id.tsx` | Add NotifyButton and PriceAlertButton |
| `app/components/features/product-card.tsx` | Add small notify icon for OOS products |

## Types

```typescript
interface CreateAlertInput {
  productId: string;
  variantId?: string;
  alertType: AlertType;
  email?: string; // Required for guests
  targetPrice?: number;
}

interface AlertWithProduct extends ProductAlert {
  product: {
    id: string;
    name: string;
    image?: string;
    currentPrice: number;
    inStock: boolean;
  };
}
```

## Zustand Store

```typescript
// app/lib/stores/alerts.ts
import { create } from 'zustand';

interface AlertsState {
  alerts: AlertWithProduct[];
  isLoading: boolean;
  
  // Actions
  fetchAlerts: () => Promise<void>;
  createAlert: (input: CreateAlertInput) => Promise<boolean>;
  removeAlert: (alertId: string) => void;
  hasAlertForProduct: (productId: string, type: AlertType) => boolean;
}

export const useAlertsStore = create<AlertsState>((set, get) => ({
  alerts: [],
  isLoading: false,
  
  fetchAlerts: async () => {
    set({ isLoading: true });
    try {
      const response = await fetch('/api/alerts');
      const data = await response.json();
      set({ alerts: data.alerts });
    } finally {
      set({ isLoading: false });
    }
  },
  
  createAlert: async (input) => {
    try {
      const response = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      
      if (response.ok) {
        const newAlert = await response.json();
        set((state) => ({
          alerts: [...state.alerts, newAlert],
        }));
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },
  
  removeAlert: async (alertId) => {
    await fetch(`/api/alerts/${alertId}`, { method: 'DELETE' });
    set((state) => ({
      alerts: state.alerts.filter((a) => a.id !== alertId),
    }));
  },
  
  hasAlertForProduct: (productId, type) => {
    return get().alerts.some(
      (a) => a.productId === productId && a.alertType === type && a.status === 'active'
    );
  },
}));
```

## UI Components

### NotifyButton (for out-of-stock products)

```tsx
// app/components/features/alerts/notify-button.tsx
import { useState } from 'react';
import { Bell, BellRinging, Check } from '@phosphor-icons/react';
import { Button } from '~/components/ui/button';
import { useAlertsStore } from '~/lib/stores/alerts';
import { useAuthStore } from '~/lib/stores/auth';
import { AlertSignupModal } from './alert-signup-modal';

interface Props {
  productId: string;
  variantId?: string;
}

export function NotifyButton({ productId, variantId }: Props) {
  const [showModal, setShowModal] = useState(false);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const userEmail = useAuthStore((s) => s.user?.email);
  const { createAlert, hasAlertForProduct } = useAlertsStore();
  
  const hasAlert = hasAlertForProduct(productId, 'back_in_stock');
  
  const handleClick = async () => {
    if (hasAlert) return; // Already subscribed
    
    if (isAuthenticated && userEmail) {
      // Direct signup for authenticated users
      await createAlert({
        productId,
        variantId,
        alertType: 'back_in_stock',
      });
    } else {
      // Show email capture modal for guests
      setShowModal(true);
    }
  };
  
  const handleGuestSignup = async (email: string) => {
    const success = await createAlert({
      productId,
      variantId,
      alertType: 'back_in_stock',
      email,
    });
    
    if (success) {
      setShowModal(false);
    }
  };
  
  if (hasAlert) {
    return (
      <Button variant="outline" disabled className="w-full">
        <Check className="w-4 h-4 mr-2" />
        You'll be notified
      </Button>
    );
  }
  
  return (
    <>
      <Button 
        variant="secondary" 
        className="w-full"
        onClick={handleClick}
      >
        <Bell className="w-4 h-4 mr-2" />
        Notify me when available
      </Button>
      
      <AlertSignupModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        onSubmit={handleGuestSignup}
        type="back_in_stock"
      />
    </>
  );
}
```

### AlertSignupModal (for guest email capture)

```tsx
// app/components/features/alerts/alert-signup-modal.tsx
import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Bell, TrendDown } from '@phosphor-icons/react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (email: string) => Promise<void>;
  type: 'back_in_stock' | 'price_drop';
}

export function AlertSignupModal({ isOpen, onClose, onSubmit, type }: Props) {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    
    try {
      await onSubmit(email);
    } finally {
      setIsSubmitting(false);
    }
  };
  
  const Icon = type === 'back_in_stock' ? Bell : TrendDown;
  const title = type === 'back_in_stock' 
    ? 'Get notified when back in stock'
    : 'Get notified on price drop';
  
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display flex items-center gap-2">
            <Icon className="w-5 h-5" />
            {title}
          </DialogTitle>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="alert-email">Email address</Label>
            <Input
              id="alert-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>
          
          <p className="text-sm text-muted-foreground">
            We'll send you one email when the product is available. 
            No spam, unsubscribe anytime.
          </p>
          
          <div className="flex gap-2 justify-end">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Subscribing...' : 'Notify Me'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
```

### MyAlertsList

```tsx
// app/components/features/alerts/my-alerts-list.tsx
import { useEffect } from 'react';
import { Bell, TrendDown, Trash, Package } from '@phosphor-icons/react';
import { Button } from '~/components/ui/button';
import { useAlertsStore } from '~/lib/stores/alerts';
import { formatCurrency, formatDate } from '~/lib/utils';

export function MyAlertsList() {
  const { alerts, isLoading, fetchAlerts, removeAlert } = useAlertsStore();
  
  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);
  
  if (isLoading) {
    return <div className="py-8 text-center">Loading alerts...</div>;
  }
  
  const activeAlerts = alerts.filter((a) => a.status === 'active');
  
  if (activeAlerts.length === 0) {
    return (
      <div className="py-12 text-center text-muted-foreground">
        <Bell className="w-12 h-12 mx-auto mb-4 opacity-50" />
        <p>You don't have any active alerts.</p>
        <p className="text-sm mt-2">
          Browse products and click "Notify me" to set alerts.
        </p>
      </div>
    );
  }
  
  return (
    <div className="divide-y">
      {activeAlerts.map((alert) => (
        <div key={alert.id} className="py-4 flex items-center gap-4">
          {alert.product.image ? (
            <img 
              src={alert.product.image} 
              alt={alert.product.name}
              className="w-16 h-16 object-cover rounded"
            />
          ) : (
            <div className="w-16 h-16 bg-muted rounded flex items-center justify-center">
              <Package className="w-6 h-6 text-muted-foreground" />
            </div>
          )}
          
          <div className="flex-1 min-w-0">
            <h3 className="font-medium truncate">{alert.product.name}</h3>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              {alert.alertType === 'back_in_stock' ? (
                <>
                  <Bell className="w-4 h-4" />
                  <span>Notify when back in stock</span>
                </>
              ) : (
                <>
                  <TrendDown className="w-4 h-4" />
                  <span>
                    Notify on price drop (was {formatCurrency(alert.originalPrice!)})
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Created {formatDate(alert.createdAt)}
            </p>
          </div>
          
          {alert.product.inStock && alert.alertType === 'back_in_stock' && (
            <span className="text-sm text-green-600 font-medium">
              Now available!
            </span>
          )}
          
          <Button
            variant="ghost"
            size="icon"
            onClick={() => removeAlert(alert.id)}
            aria-label="Remove alert"
          >
            <Trash className="w-4 h-4" />
          </Button>
        </div>
      ))}
    </div>
  );
}
```

## API Route

```typescript
// app/routes/api.alerts.tsx
import type { Route } from './+types/api.alerts';
import { getSession } from '~/lib/session.server';
import { createApiClient, getMyAlerts, createProductAlert } from '~/lib/rest/api.server';

// GET: Fetch user's alerts
export async function loader({ request }: Route.LoaderArgs) {
  const session = await getSession(request);

  if (!session) {
    return Response.json({ alerts: [] });
  }

  const { data } = await getMyAlerts(await createApiClient(request));

  return Response.json({ alerts: data?.alerts ?? [] });
}

// POST: Create new alert
export async function action({ request }: Route.ActionArgs) {
  const session = await getSession(request);
  const body = await request.json();
  
  const { productId, variantId, alertType, email, targetPrice } = body;
  
  // Validate email for guest users
  const alertEmail = session ? session.user.email : email;

  if (!alertEmail) {
    return Response.json({ error: 'Email required' }, { status: 400 });
  }

  const { data, error } = await createProductAlert(await createApiClient(request), {
    productId,
    variantId,
    alertType,
    email: alertEmail,
    targetPrice,
  });

  return error ? Response.json({ error: error.message, apiError: error }, { status: error.status }) : Response.json(data);
}
```

## API Endpoints (backend work)

New Storefront REST API endpoints, each wrapped by a function in `app/lib/rest/api.server.ts`:

| Endpoint | Function | Purpose |
|----------|----------|---------|
| `GET /me/alerts` | `getMyAlerts` | The shopper's alerts, each with its product (`id`, `title`, `price`, `main_photo`, `inventory_available`) |
| `POST /alerts` | `createProductAlert` | Body: `product_id`, `variant_id`, `alert_type`, `email`, `target_price`. Works signed out for back-in-stock alerts by email |
| `DELETE /me/alerts/:id` | `removeProductAlert` | Remove one alert |

Alert fields: `id`, `product_id`, `alert_type`, `original_price`, `status`, `created_at`.

## Edge Cases

1. **Product deleted** - Keep alert record, mark as expired, don't send notification
2. **Duplicate signups** - Return success but don't create duplicate
3. **Invalid email** - Validate format client and server side
4. **Rapid stock changes** - Debounce notifications to avoid spam
5. **Price increase** - Don't notify for price drop alerts
6. **Alert expiration** - Auto-expire after 90 days if not triggered
7. **Unsubscribe link** - Include in all notification emails

## Testing Checklist

- [ ] Notify button appears on out-of-stock products
- [ ] Authenticated user can create alert with one click
- [ ] Guest user sees email capture modal
- [ ] Email validation works
- [ ] Success state shown after signup
- [ ] Duplicate alert prevented
- [ ] My Alerts page shows all active alerts
- [ ] Can remove alert from My Alerts
- [ ] Price drop alert captures original price
- [ ] (Backend) Email sent when product back in stock
- [ ] (Backend) Email sent when price drops
