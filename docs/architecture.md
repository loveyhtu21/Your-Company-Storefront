# Skutally E-commerce Storefront

> A modern B2B/B2C e-commerce storefront built with React, shadcn/ui, and Phosphor Icons. This context file serves as the single source of truth for AI assistants and developers.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Tech Stack](#tech-stack)
3. [Architecture](#architecture)
4. [Design System](#design-system)
5. [Frontend Design Guidelines](#frontend-design-guidelines)
6. [Feature Specifications](#feature-specifications)
7. [API Integration](#api-integration)
8. [Code Conventions](#code-conventions)
9. [File Structure](#file-structure)

---

## Project Overview

### Purpose

Skutally Storefront is a white-label e-commerce platform for B2B and B2C sales. It connects to the Skutally backend through the signed Storefront REST API and supports:

- Multi-location inventory management
- Pickup, shipping and delivery fulfillment
- Passwordless authentication
- Multi-account switching for B2B customers
- Stripe payment processing
- Real-time customer support via Intercom

### Target Users

- **B2B Customers**: Businesses ordering in bulk with credit terms
- **B2C Customers**: Individual consumers with standard checkout
- **Account Admins**: Managing multiple company contacts

### Core Features

| Feature | Description |
|---------|-------------|
| Product Catalog | Searchable product grid with infinite scroll |
| Multi-location | Location-based pricing and inventory |
| Shopping Cart | Real-time sync with backend |
| Checkout | Pickup, shipping, or delivery with address selection |
| Payments | Stripe integration with saved payment methods |
| Orders | Order history, sales orders with filtering by status |
| Draft Orders | Quotes/draft orders with status tracking (draft, sent, expired, archived, ordered) |
| Customer Profile | Update profile and manage addresses with primary address support |
| Account Switching | B2B users can switch between multiple company accounts |
| White-label | Dynamic branding (logo, colors) per account |

---

## Tech Stack

### Core Framework

| Package | Version | Purpose |
|---------|---------|---------|
| `remix` | ^2.x | Full-stack React framework |
| `react` | ^19.x | UI library with Server Components |
| `react-dom` | ^19.x | React DOM renderer |
| `typescript` | ^5.x | Type safety |

### UI & Styling

| Package | Version | Purpose |
|---------|---------|---------|
| `tailwindcss` | ^4.x | Utility-first CSS |
| `@radix-ui/*` | latest | Accessible primitives (via shadcn) |
| `class-variance-authority` | latest | Component variants |
| `clsx` | latest | Conditional classes |
| `tailwind-merge` | latest | Merge Tailwind classes |
| `@phosphor-icons/react` | latest | Icon library |

### State & Data

| Package | Version | Purpose |
|---------|---------|---------|
| `zustand` | ^4.x | Client state management |
| `zod` | ^3.x | Schema validation |

### Forms & Validation

| Package | Version | Purpose |
|---------|---------|---------|
| `react-hook-form` | ^7.x | Form management |
| `@hookform/resolvers` | latest | Zod integration |

### Payments & Auth

| Package | Version | Purpose |
|---------|---------|---------|
| `@stripe/stripe-js` | ^4.x | Stripe SDK |
| `@stripe/react-stripe-js` | ^2.x | Stripe React components |
| `remix-auth` | latest | Authentication strategies |

### Utilities

| Package | Version | Purpose |
|---------|---------|---------|
| `date-fns` | latest | Date formatting |
| `sonner` | latest | Toast notifications |
| `nuqs` | latest | URL state management |

---

## Architecture

### System Overview

```
┌─────────────────────────────────────────────────────────────┐
│                      Remix Application                       │
├─────────────────────────────────────────────────────────────┤
│  Routes (SSR)          │  Actions (Server)                  │
│  ├── / (redirect)      │  ├── login.action                  │
│  ├── /login            │  ├── cart.action                   │
│  ├── /signup           │  ├── checkout.action               │
│  ├── /products         │  └── payment.action                │
│  ├── /products/:id     │                                    │
│  ├── /cart             ├──────────────────────────────────── │
│  ├── /checkout         │  Loaders (Server)                  │
│  ├── /orders           │  ├── account.loader                │
│  └── /orders/:id       │  ├── products.loader               │
│                        │  ├── cart.loader                   │
│                        │  └── orders.loader                 │
├─────────────────────────────────────────────────────────────┤
│                    Client State (Zustand)                    │
│  ├── useCartStore      (optimistic cart updates)            │
│  ├── useAccountStore   (user session, branding)             │
│  └── useSearchStore    (search filters)                     │
├─────────────────────────────────────────────────────────────┤
│                    External Services                         │
│  ├── Skutally Storefront REST API (products, orders, auth)  │
│  ├── Stripe               (payments)                        │
│  ├── Intercom             (customer support)                │
│  └── Google Maps API      (address autocomplete, maps)      │
└─────────────────────────────────────────────────────────────┘
```

### Data Flow

1. **Server-side**: Loaders call the Storefront REST API (`app/lib/rest/api.server.ts`), pass to components
2. **Client-side**: Zustand stores for optimistic updates and UI state
3. **Writes**: Actions handle form submissions and call the REST API
4. **Real-time**: Cart syncs with backend on every change

### Authentication Flow

```
1. User enters email on /login
2. Server calls signInSendCode mutation
3. User receives 6-digit code via email
4. User enters code on /code/:email
5. Server calls signIn mutation, receives JWT
6. JWT stored in HTTP-only cookie (session)
7. All subsequent requests include session cookie
```

### Session Management

**Cookie Configuration** (`app/lib/session.server.ts`):

| Setting | Value | Purpose |
|---------|-------|---------|
| `httpOnly` | `true` | Prevents XSS attacks |
| `secure` | `true` (prod) | HTTPS only in production |
| `sameSite` | `lax` | CSRF protection |
| `maxAge` | 365 days | Long-lived sessions |

**Rolling Sessions**:

Sessions refresh once per day (not every request) to balance security and performance:

```typescript
// Session includes lastRefreshed timestamp
interface SessionData {
  token: string;
  user: { ... };
  lastRefreshed?: number;  // Unix timestamp
}

// Only refresh if 24+ hours since last refresh
if (shouldRefreshSession(session)) {
  headers["Set-Cookie"] = await refreshSession(session);
}
```

**Why Once Per Day**:
- Reduces `Set-Cookie` header overhead on every request
- Still maintains rolling expiration (365 days from last visit)
- User stays signed in unless 365+ days inactive

**Backend JWT**:
- The backend issues JWTs without expiration (`exp` claim)
- Session expiration is controlled entirely by the frontend cookie

---

## Design System

### Color Palette

Use CSS variables for theming. The account's `brandingPrimaryColor` overrides the default.

```css
:root {
  /* Base colors - Dark theme inspired */
  --background: 0 0% 3%;
  --foreground: 0 0% 98%;
  
  /* Card and surfaces */
  --card: 0 0% 6%;
  --card-foreground: 0 0% 98%;
  
  /* Primary - Overridden by account branding */
  --primary: 142 76% 36%;
  --primary-foreground: 0 0% 98%;
  
  /* Secondary */
  --secondary: 0 0% 12%;
  --secondary-foreground: 0 0% 98%;
  
  /* Muted */
  --muted: 0 0% 15%;
  --muted-foreground: 0 0% 64%;
  
  /* Accent */
  --accent: 142 76% 36%;
  --accent-foreground: 0 0% 98%;
  
  /* Destructive */
  --destructive: 0 84% 60%;
  --destructive-foreground: 0 0% 98%;
  
  /* Border and input */
  --border: 0 0% 18%;
  --input: 0 0% 18%;
  --ring: 142 76% 36%;
  
  /* Radius */
  --radius: 0.75rem;
}
```

### Typography

**DO NOT USE**: Inter, Roboto, Arial, system fonts, or any generic sans-serif.

**RECOMMENDED FONTS** (pick one or combine):

| Category | Fonts |
|----------|-------|
| Display | **Clash Display** (selected) |
| Body | **Archivo** (selected) |
| Mono | JetBrains Mono, Berkeley Mono, Geist Mono |
| Accent | Fraunces, Gambarino, Zodiak |

```css
/* Font stack - Clash Display + Archivo */
:root {
  --font-display: 'Clash Display', sans-serif;
  --font-body: 'Archivo', sans-serif;
  --font-mono: 'JetBrains Mono', monospace;
}
```

### Spacing Scale

Use Tailwind's default spacing with these semantic tokens:

```css
:root {
  --space-page: 1.5rem;      /* Page padding */
  --space-section: 4rem;     /* Between sections */
  --space-card: 1.25rem;     /* Card padding */
  --space-inline: 0.5rem;    /* Inline elements */
}
```

### Component Patterns

#### Cards

```tsx
<Card className="group relative overflow-hidden border-border/50 bg-card/50 backdrop-blur-sm transition-all hover:border-primary/50 hover:shadow-lg hover:shadow-primary/5">
  <CardHeader>
    <CardTitle className="font-display text-lg">{title}</CardTitle>
  </CardHeader>
  <CardContent>{children}</CardContent>
</Card>
```

#### Buttons

```tsx
// Primary action
<Button size="lg" className="font-medium tracking-wide">
  Add to Cart
</Button>

// Secondary action
<Button variant="outline" className="border-border/50 hover:border-primary/50">
  View Details
</Button>

// Icon button
<Button variant="ghost" size="icon">
  <ShoppingCart className="h-5 w-5" />
</Button>
```

#### Form Fields

```tsx
<Field>
  <Label>Email</Label>
  <Input 
    type="email" 
    placeholder="you@example.com"
    className="bg-background/50"
  />
  <FieldError>{errors.email?.message}</FieldError>
</Field>
```

---

## Frontend Design Guidelines

### Core Principles

These guidelines ensure distinctive, high-quality UI that avoids generic "AI slop" aesthetics.

#### 1. Typography Excellence

- Choose fonts that are **beautiful, unique, and interesting**
- Pair a display font with a body font (e.g., Clash Display + Satoshi)
- Use proper typographic hierarchy with clear size/weight differences
- Letter-spacing: tight for headings, normal for body

```tsx
// Good
<h1 className="font-display text-4xl font-bold tracking-tight">
  Premium Products
</h1>

// Bad - generic
<h1 className="text-2xl font-bold">Products</h1>
```

#### 2. Bold Color Palettes

- Commit to a cohesive aesthetic (dark mode preferred for e-commerce)
- Use **dominant colors with sharp accents**, not timid even distributions
- Accent colors should be intentional and consistent
- Background should create atmosphere, not be plain solid colors

```tsx
// Good - layered background with gradient
<div className="bg-gradient-to-br from-background via-background to-primary/5">

// Bad - flat solid background
<div className="bg-white">
```

#### 3. Meaningful Motion

- Use animations for page load reveals (staggered `animation-delay`)
- Hover states should feel responsive and intentional
- Focus on high-impact moments over scattered micro-interactions
- CSS transitions for most cases; Framer Motion for complex sequences

```tsx
// Staggered reveal on page load
<div className="animate-in fade-in slide-in-from-bottom-4 duration-500"
     style={{ animationDelay: `${index * 100}ms` }}>
  {child}
</div>
```

#### 4. Texture and Depth

- Layer gradients, subtle patterns, and shadows
- Use `backdrop-blur` for glass morphism effects
- Shadows should be colored (using primary color)
- Borders should be subtle (`border-border/50`)

```tsx
// Glass card effect
<div className="rounded-xl border border-border/50 bg-card/50 backdrop-blur-sm shadow-xl shadow-primary/5">
```

#### 5. Layout Innovation

- Use asymmetry and negative space intentionally
- Grid-breaking elements create visual interest
- Full-width sections alternating with contained content
- Generous whitespace between sections

### Anti-Patterns to Avoid

| Avoid | Instead |
|-------|---------|
| Generic fonts (Inter, Roboto) | Distinctive typography |
| Purple gradients on white | Bold, committed color schemes |
| Uniform gray borders | Subtle, contextual borders |
| Flat solid backgrounds | Gradients, texture, depth |
| Cookie-cutter layouts | Asymmetry, visual rhythm |
| Scattered micro-animations | Orchestrated reveal sequences |

---

## Feature Specifications

### 1. Authentication

#### Passwordless Login

```
Route: /login
Method: POST (action)

1. User enters email
2. Action calls SignInSendCode mutation
3. Redirect to /verify/:email
4. User enters 6-digit code
5. Action calls SignIn mutation
6. Store JWT in session cookie
7. Redirect to /products
```

#### Data Types

```typescript
interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phoneNumber?: string;
  intercomId?: string;
  companyContacts: CompanyContact[];
  addresses?: Address[];
}

interface Company {
  id: string;
  businessName?: string;
}

interface Address {
  id: string;
  address1?: string;
  address2?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  countryCode?: string;
  isPrimary?: boolean;  // Indicates primary shipping/billing address
}

interface Session {
  token: string;
  user: User;
  expiresAt: Date;
}
```

#### Account Switching (B2B Multi-Account)

**Feature**: Users with multiple company accounts can switch between them without logging out.

**Use Case**: B2B customers who manage multiple companies (e.g., personal account + Company A + Company B).

```
Flow:
1. User logs in with email that has multiple companyContacts
2. AccountSync component populates account store with full customer data
3. AccountSwitcher component appears in header (if companyContacts.length > 0)
4. User selects different account from dropdown
5. Component calls /api/account/switch with contactId
6. API route calls `PUT /me/contact` on the REST API
7. Backend returns a new session for the selected account
8. Session cookie updated with new token
9. Page reloads with new account context (branding, cart cleared)
```

**Key Components**:

```typescript
// Component: app/components/features/account-switcher.tsx
export function AccountSwitcher() {
  const { user, selectedContactId, setSelectedContact } = useAccountStore();
  // Shows dropdown only if user.companyContacts.length > 0
  // Displays business name + email for each account
  // Indicates current account with checkmark
}

// Sync Component: app/components/account-sync.tsx
export function AccountSync({ fullCustomer }: { fullCustomer: User | null }) {
  // Syncs full customer data (including companyContacts) to account store
  // Called in root.tsx after authentication
}

// API Route: app/routes/api.account.switch.tsx
export async function action({ request }) {
  // 1. Get contactId from request body
  // 2. PUT /me/contact with the shopper's session
  // 3. Receive the new session for the selected account
  // 4. Update session cookie
  // 5. Return success
}
```

**Data Flow**:

```
Login (POST /auth/sessions) → Signs the shopper in
       ↓
Root Loader (GET /me) → Fetches full customer data, with companyContacts
       ↓
AccountSync Component → Populates useAccountStore
       ↓
AccountSwitcher Component → Reads from useAccountStore().user.companyContacts
       ↓
User Selects Account → Calls /api/account/switch
       ↓
API Route → PUT /me/contact → New session
       ↓
Session Updated → Page reloads with new account context
```

**Behavior**:
- **Cart**: Cleared on account switch (via AuthSync detecting user ID change)
- **Branding**: New account's logo/colors loaded from root loader
- **Visibility**: Only shows when `companyContacts.length > 0`
- **UI Location**: Desktop header + Mobile menu

**Files**:
- `app/components/features/account-switcher.tsx` - Dropdown component
- `app/components/account-sync.tsx` - Sync component
- `app/routes/api.account.switch.tsx` - API route
- `app/root.tsx` - root loader, `GET /me` (includes companyContacts)

### Logout Flow

**Feature**: Proper logout clears all client-side stores and server session.

**Important**: The app uses three persisted Zustand stores that must ALL be cleared on logout:

| Store | Purpose | Clear Method |
|-------|---------|--------------|
| `useAuthStore` | User identity, isAuthenticated | `logout()` or `setUser(null)` |
| `useCartStore` | Shopping cart items | `clearCart()` |
| `useAccountStore` | B2B account context, company contacts | `clearAccount()` |

**Flow**:

```
1. User clicks Sign Out (header dropdown or mobile menu)
2. handleLogout() in Header clears all three stores immediately
3. Navigation to /api/logout destroys server session cookie
4. Redirect to home page
5. AuthSync detects server says no user → ensures stores are cleared
```

**Key Pattern - AuthSync Logout Detection**:

```typescript
// app/components/auth-sync.tsx
// Detects when server session is gone but client stores have stale data
if (!user && storeUser) {
  // Server says logged out, clear everything
  setUser(null);
  clearCart();
  clearAccount();  // IMPORTANT: Don't forget this!
}
```

**Why All Three Stores Matter**:

- **Auth store stale**: User appears logged in, can access protected routes
- **Cart store stale**: Previous user's cart items visible
- **Account store stale**: AccountSwitcher shows with previous user's companies

**Conditional UI Rendering**:

Components that depend on auth state should check `isAuthenticated` BEFORE rendering:

```typescript
// Correct - waits for hydration and checks auth
const isAuthenticated = isHydrated ? authStore.isAuthenticated : false;

{isAuthenticated && <AccountSwitcher />}
```

**Anti-pattern**:

```typescript
// Wrong - reads directly from persisted store, may show stale data
const { originalUser } = useAccountStore();
{originalUser?.companyContacts && <AccountSwitcher />}
```

**Files**:
- `app/components/auth-sync.tsx` - Clears all stores when server logout detected
- `app/components/layout/header.tsx` - handleLogout clears stores, conditional rendering
- `app/routes/api.logout.tsx` - Destroys server session cookie
- `app/lib/session.server.ts` - destroySession() implementation

### 2. Product Catalog

#### Listing

```
Route: /products
Loader: Fetch variants with pagination

Features:
- Infinite scroll (Intersection Observer)
- Search by text
- Filter by location (for pickup)
- Grid layout (responsive columns)
```

#### Product Card

```typescript
interface ProductCardProps {
  id: string;
  title: string;
  sku: string;
  price: number;
  defaultPrice?: number;
  imageUrl?: string;
  inventoryAvailable: number;
  options?: string[];
}
```

### 3. Shopping Cart

#### Cart Store (Zustand)

```typescript
interface CartStore {
  items: CartItem[];
  isLoading: boolean;
  
  // Actions
  addItem: (item: CartItem, quantity: number) => void;
  updateItem: (cartId: string, quantity: number) => void;
  removeItem: (cartId: string) => void;
  clearCart: () => void;
  
  // Computed
  totalItems: number;
  subtotal: number;
}

interface CartItem {
  cartId: string;
  variantId: string;
  name: string;
  sku: string;
  price: number;
  quantity: number;
  stock: number;
  imageUrl?: string;
  locationId: string;
  locationName: string;
}
```

#### Cart Sync

- Optimistic updates in Zustand store
- Background sync through the cart calls in `app/lib/rest/api.server.ts`
- Rollback on error with toast notification
- Inventory validation before add

### 4. Checkout

#### Flow

```
1. /cart - Review items, select fulfillment type
2. /checkout - Address selection (pickup location or shipping)
3. /checkout/payment - Stripe payment form
4. /orders/:id - Confirmation
```

#### Fulfillment Types

```typescript
type FulfillmentType = 'pick_up' | 'ship';

interface CheckoutState {
  fulfillmentType: FulfillmentType;
  locationId?: string;        // For pickup
  shippingAddressId?: string; // For shipping
  shippingRateId?: string;
}
```

### 5. Payments

#### Stripe Integration

```typescript
// Server-side: Create Payment Intent
const { paymentIntentClientSecret, customerSessionClientSecret } = 
  await updateCart({
    locationId,
    destinationType,
    destinationAddressId,
    shippingRateId
  });

// Client-side: Stripe Elements
<Elements stripe={stripePromise} options={{ clientSecret }}>
  <PaymentForm />
</Elements>
```

#### Payment Methods

- Credit/Debit cards via Stripe
- Saved payment methods
- Payment by terms (B2B credit)

### 6. Orders

#### Order States

```typescript
type FinancialStatus = 'pending' | 'paid' | 'partially_paid' | 'refunded';
type FulfillmentStatus = 'unfulfilled' | 'fulfilled' | 'partially_fulfilled';
type DraftStatus = 'draft' | 'sent' | 'expired' | 'archived' | 'ordered';

interface Order {
  id: string;
  number: string;
  formattedNumber: string;
  isDraft: boolean;
  status: string;
  financialStatus: FinancialStatus;
  fulfillmentStatus: FulfillmentStatus;
  draftStatus?: DraftStatus;
  createdAt?: string;
  
  // Totals
  subtotal: number;
  totalTax: number;
  totalShipping: number;
  total: number;
  balanceDue: number;
  
  // Relations
  lineItems: OrderLineItem[];
  location?: Location;
  destinationAddress?: Address;
  billingAddress?: Address;
}

interface DraftOrder {
  id: string;
  formattedNumber?: string;
  draftStatus?: DraftStatus;
  createdAt?: string;
  total?: number;
  lineItems?: { nodes: DraftOrderLineItem[] };
}

interface DraftOrderLineItem {
  id: string;
  sku?: string;
  description?: string;
  quantity?: number;
  unitPrice?: number;
}
```

---

## API Integration

The storefront talks to Skutally only through the signed **Storefront REST API**
(`/storefront/v1`). See `AGENTS.md` → "Skutally REST API and versioning" for keys,
signing and versioning.

| File | Role |
|------|------|
| `app/lib/rest/client.server.ts` | `restRequest(method, path, options)`: signs and sends one request. Server-only. |
| `app/lib/rest/shopper.server.ts` | `shopperRequest(session, ...)`: a request as the signed-in shopper, refreshing their token when needed. |
| `app/lib/rest/api.server.ts` | One function per thing a screen needs, e.g. `getCart(api)`, `getVariants(api, {...})`, `placeOrder(api, {...})`. |
| `app/lib/rest/adapters.ts` | Turns REST responses into the shapes the screens read (camelCase, plain arrays, numbers for money); a paged list is `{ items, totalCount, hasMore, nextCursor }`. |

A loader or action makes a client for the request, then calls what it needs:

```typescript
import { createApiClient, getAccount, getCart } from "~/lib/rest/api.server";

export async function loader({ request }: Route.LoaderArgs) {
  const api = await createApiClient(request);
  const [account, cart] = await Promise.all([getAccount(api), getCart(api)]);
  if (cart.error) return { apiError: cart.error };
  return { account: account.data?.account, cart: cart.data?.cart };
}
```

Every call answers `{ data, error }` and never throws. Return `error` under the
`apiError` key and `ApiErrorProvider` shows it as a toast.

| Area | Calls |
|------|-------|
| Store and catalog | `getAccount`, `getVariants`, `getVariant`, `getProductTypes`, `getMakes`, `getModels`, `getYears`, `getSubModels` |
| Shopper | `getMe`, `updateCustomer`, `addCustomerAddress`, `updateCustomerAddress`, `updateCustomerPaymentMethod`, `removeCustomerPaymentMethod`, `createNorthStorageSession`, `addNorthCustomerPaymentMethod` |
| Cart | `getCart`, `addCartItem`, `updateCartItem`, `removeCartItem`, `emptyCart` |
| Checkout and payments | `getCheckoutOptions`, `updateCartCheckout`, `placeOrder`, `createNorthCheckoutSession`, `requestQuote`, `getStripeIntents`, `addStripePayment` |
| Orders | `getMyOrders`, `getMyOrder`, `getSalesOrder` |

Sign-in, sign-up and account switching call `restRequest` / `shopperRequest`
directly (`/auth/*`, `PUT /me/contact`).

---

## Code Conventions

### File Naming

```
kebab-case for files and directories
PascalCase for components
camelCase for functions and variables
SCREAMING_SNAKE_CASE for constants
```

### Directory Structure

```
app/
├── components/           # Shared UI components
│   ├── ui/              # shadcn/ui components
│   ├── forms/           # Form components
│   ├── layout/          # Layout components
│   └── features/        # Feature-specific components
├── lib/
│   ├── rest/            # Storefront REST API client and calls
│   ├── stores/          # Zustand stores
│   ├── hooks/           # Custom React hooks
│   ├── utils/           # Utility functions
│   └── types/           # TypeScript types
├── routes/              # Remix routes
│   ├── _index.tsx
│   ├── login.tsx
│   ├── products._index.tsx
│   ├── products.$id.tsx
│   ├── cart.tsx
│   ├── checkout.tsx
│   └── orders.$id.tsx
└── styles/
    └── tailwind.css
```

### Component Structure

```tsx
// app/components/features/product-card.tsx

import { Link } from '@remix-run/react';
import { ShoppingCart, Plus, Minus } from '@phosphor-icons/react';
import { Button } from '~/components/ui/button';
import { Card, CardContent } from '~/components/ui/card';
import { formatCurrency } from '~/lib/utils/format';
import type { Product } from '~/lib/types';

interface ProductCardProps {
  product: Product;
  onAddToCart?: (productId: string) => void;
}

export function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const { id, title, price, imageUrl, inventoryAvailable } = product;
  
  return (
    <Card className="group relative overflow-hidden">
      <Link to={`/products/${id}`} className="block">
        <div className="aspect-square overflow-hidden">
          <img
            src={imageUrl || '/placeholder.svg'}
            alt={title}
            className="h-full w-full object-cover transition-transform group-hover:scale-105"
          />
        </div>
      </Link>
      <CardContent className="p-4">
        <h3 className="font-display text-sm font-medium line-clamp-2">
          {title}
        </h3>
        <p className="mt-1 text-lg font-bold text-primary">
          {formatCurrency(price)}
        </p>
        <Button
          size="sm"
          className="mt-3 w-full"
          disabled={inventoryAvailable <= 0}
          onClick={() => onAddToCart?.(id)}
        >
          <ShoppingCart className="mr-2 h-4 w-4" />
          Add to Cart
        </Button>
      </CardContent>
    </Card>
  );
}
```

### Import Order

```typescript
// 1. React/Remix imports
import { useState, useEffect } from 'react';
import { useLoaderData, Form } from '@remix-run/react';

// 2. Third-party imports
import { ShoppingCart } from '@phosphor-icons/react';
import { useForm } from 'react-hook-form';

// 3. Internal absolute imports (~/...)
import { Button } from '~/components/ui/button';
import { useCartStore } from '~/lib/stores/cart';
import { formatCurrency } from '~/lib/utils/format';

// 4. Types (last)
import type { Product } from '~/lib/types';
```

### TypeScript Guidelines

- Use `interface` for object shapes, `type` for unions/intersections
- Prefer explicit return types on exported functions
- Use `unknown` over `any` when type is uncertain
- Leverage Zod for runtime validation

```typescript
// Zod schema with TypeScript inference
import { z } from 'zod';

export const ProductSchema = z.object({
  id: z.string(),
  title: z.string(),
  price: z.number().positive(),
  sku: z.string(),
  inventoryAvailable: z.number().int().min(0),
});

export type Product = z.infer<typeof ProductSchema>;
```

---

## File Structure

### Complete Project Structure

```
skutally-storefront/
├── app/
│   ├── components/
│   │   ├── ui/                    # shadcn/ui components
│   │   │   ├── button.tsx
│   │   │   ├── card.tsx
│   │   │   ├── input.tsx
│   │   │   ├── dialog.tsx
│   │   │   ├── dropdown-menu.tsx
│   │   │   ├── toast.tsx
│   │   │   └── ...
│   │   ├── forms/
│   │   │   ├── login-form.tsx
│   │   │   ├── signup-form.tsx
│   │   │   ├── address-form.tsx
│   │   │   └── payment-form.tsx
│   │   ├── layout/
│   │   │   ├── header.tsx
│   │   │   ├── footer.tsx
│   │   │   ├── sidebar.tsx
│   │   │   └── mobile-nav.tsx
│   │   ├── providers/
│   │   │   ├── brand-provider.tsx
│   │   │   └── index.ts
│   │   ├── auth-sync.tsx           # Syncs server session to auth store
│   │   ├── account-sync.tsx        # Syncs full customer data to account store
│   │   └── features/
│   │       ├── product-card.tsx
│   │       ├── product-grid.tsx
│   │       ├── cart-sheet.tsx
│   │       ├── cart-item.tsx
│   │       ├── order-summary.tsx
│   │       ├── order-card.tsx
│   │       ├── address-selector.tsx
│   │       └── account-switcher.tsx  # Multi-account switcher dropdown
│   ├── lib/
│   │   ├── rest/
│   │   │   ├── client.server.ts    # Signed REST requests
│   │   │   ├── shopper.server.ts   # Requests as the signed-in shopper
│   │   │   ├── api.server.ts       # One function per call: getCart, placeOrder, ...
│   │   │   ├── adapters.ts         # REST responses → the shapes screens read
│   │   │   └── types.ts
│   │   ├── stores/
│   │   │   ├── cart.ts
│   │   │   ├── account.ts
│   │   │   └── search.ts
│   │   ├── hooks/
│   │   │   ├── use-cart.ts
│   │   │   ├── use-infinite-scroll.ts
│   │   │   └── use-debounce.ts
│   │   ├── utils/
│   │   │   ├── format.ts
│   │   │   ├── cn.ts
│   │   │   └── validation.ts
│   │   └── types/
│   │       ├── account.ts
│   │       ├── cart.ts
│   │       ├── product.ts
│   │       ├── order.ts
│   │       ├── location.ts
│   │       └── user.ts
│   ├── routes/
│   │   ├── _index.tsx             # Redirect to /products or /login
│   │   ├── _auth.tsx              # Auth layout
│   │   ├── _auth.login.tsx
│   │   ├── _auth.signup.tsx
│   │   ├── _auth.verify.$email.tsx
│   │   ├── _app.tsx               # App layout (authenticated)
│   │   ├── _app.products._index.tsx
│   │   ├── _app.products.$id.tsx
│   │   ├── _app.cart.tsx
│   │   ├── _app.checkout.tsx
│   │   ├── _app.checkout.payment.tsx
│   │   ├── _app.orders._index.tsx
│   │   ├── _app.orders.$id.tsx
│   │   ├── _app.orders.$id.invoice.tsx
│   │   ├── _app.profile.tsx
│   │   ├── api.account.switch.tsx  # Account switching API route
│   │   ├── api.checkout.tsx        # Checkout API operations
│   │   └── api.cart.tsx            # Cart API operations
│   ├── styles/
│   │   └── tailwind.css
│   ├── entry.client.tsx
│   ├── entry.server.tsx
│   └── root.tsx
├── public/
│   ├── fonts/
│   └── images/
├── .env
├── .env.example
├── package.json
├── remix.config.js
├── tailwind.config.ts
├── tsconfig.json
└── README.md
```

---

## Environment Variables

```bash
# .env.example
```

---

## Getting Started

### Prerequisites

- Node.js 20+
- pnpm 8+

### Installation

```bash
# Clone and install
pnpm create remix@latest skutally-storefront
cd skutally-storefront
pnpm install

# Add shadcn/ui
pnpm dlx shadcn@latest init
pnpm dlx shadcn@latest add button card input dialog sheet toast

# Add other dependencies
pnpm add zustand @phosphor-icons/react
pnpm add @stripe/stripe-js @stripe/react-stripe-js
pnpm add react-hook-form @hookform/resolvers zod
pnpm add date-fns sonner nuqs

# Start development
pnpm dev
```

---

## References

- [Remix Documentation](https://remix.run/docs)
- [shadcn/ui Components](https://ui.shadcn.com)
- [Phosphor Icons](https://phosphoricons.com)
- [Tailwind CSS v4](https://tailwindcss.com)
- [Zustand](https://zustand-demo.pmnd.rs/)
- [Stripe Elements](https://stripe.com/docs/stripe-js)
