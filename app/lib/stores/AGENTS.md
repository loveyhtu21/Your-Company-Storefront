# Zustand Stores

## Conventions

- Each store is a single file exporting a Zustand store hook
- Use `persist` middleware for stores that need localStorage persistence
- Prefix store hooks with `use` (e.g., `useCartStore`)

## Available Stores

| Store | Purpose | Persisted |
|-------|---------|-----------|
| `cart.ts` | Shopping cart state, optimistic updates | Yes |
| `auth.ts` | Authentication state, user session | No (cookie-based) |
| `account.ts` | Account branding, locations | No |
| `search.ts` | Search filters, pagination | No |

## Cart Store Pattern

The cart store uses optimistic updates with server sync:

```typescript
// 1. Update state immediately (optimistic)
set({ items: [...items, newItem] });

// 2. Sync with server in background
await syncToServer(newItem);

// 3. Rollback on error
if (error) set({ items: previousItems });
```

## Adding New Stores

1. Create `app/lib/stores/{name}.ts`
2. Export from `app/lib/stores/index.ts`
3. Use `create` from `zustand`
4. Add `persist` if localStorage needed:

```typescript
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface MyStore {
  value: string;
  setValue: (v: string) => void;
}

export const useMyStore = create<MyStore>()(
  persist(
    (set) => ({
      value: '',
      setValue: (v) => set({ value: v }),
    }),
    { name: 'my-store' }
  )
);
```

## Testing Stores

- Check localStorage in DevTools > Application > Local Storage
- Only `skutally-cart` should be in localStorage (cart is persisted for guest support)
- `skutally-auth` and `skutally-account` should NOT be in localStorage (they sync from server session)
