# AGENTS.md

Guidelines for AI agents working on Skutally Storefront.

## Repository Structure

This is a React Router (Remix) e-commerce storefront for B2B/B2C sales:

```
skutally-storefront/
├── app/
│   ├── brand.config.ts      # Store branding: name, logo, favicon
│   ├── general.config.ts    # Store settings: shipping offer
│   ├── components/
│   │   ├── ui/              # shadcn/ui components
│   │   ├── features/        # Feature-specific components
│   │   ├── layout/          # Header, Footer, MainLayout
│   │   ├── providers/       # React context providers
│   │   └── stripe/          # Stripe payment components
│   ├── lib/
│   │   ├── rest/            # Storefront REST API: client, calls, adapters
│   │   ├── stores/          # Zustand client state
│   │   ├── hooks/           # Custom React hooks
│   │   ├── brand/           # White-label branding logic
│   │   └── types/           # TypeScript types
│   └── routes/              # Remix routes and API endpoints
├── public/brand/            # Logo + favicon assets (see its README.md)
├── docs/                    # Architecture, patterns, test plans
├── .agents/skills/          # Project-local agent skills
└── .cursor/                 # Cursor IDE config (commands, plans)
```

## Essential Commands

```bash
pnpm quickstart       # First-time setup of a fork: branch, branding, .env (scripts/quickstart.mjs)
pnpm install          # Install dependencies
pnpm dev              # Start development server
pnpm typecheck        # TypeScript validation
pnpm lint             # ESLint check
pnpm build            # Build for production
```

## Code Style

- **TypeScript**: Strict mode enabled
- **Icons**: Use `@phosphor-icons/react`, never Lucide or Heroicons
- **Fonts**: Clash Display (headings) + Archivo (body), never Inter/Roboto
- **Components**: Follow shadcn/ui patterns in `app/components/ui/`
- **State**: Zustand stores in `app/lib/stores/` for client state
- **API**: Storefront REST calls in `app/lib/rest/api.server.ts`

### File Naming

```
kebab-case       # Files and directories (e.g., product-card.tsx)
PascalCase       # Components (e.g., ProductCard)
camelCase        # Functions and variables
SCREAMING_SNAKE  # Constants
```

### Import Order

```typescript
// 1. React/Remix
import { useState } from 'react';
import { useLoaderData } from 'react-router';

// 2. Third-party
import { ShoppingCart } from '@phosphor-icons/react';

// 3. Internal (~/...)
import { Button } from '~/components/ui/button';

// 4. Types (last)
import type { Product } from '~/lib/types';
```

## Architecture

### Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | React Router (Remix) v7, React 19 |
| Styling | Tailwind CSS v4, shadcn/ui, Radix UI |
| State | Zustand (client), React Router loaders (server) |
| API | Skutally Storefront REST (signed, `app/lib/rest/`) |
| Payments | Stripe Elements |
| Icons | Phosphor Icons |

### Data Flow

```
┌─────────────────────────────────────────────────────────────┐
│                    Remix Application                         │
├─────────────────────────────────────────────────────────────┤
│  Loaders (Server)         │  Actions (Server)               │
│  ├── account.loader       │  ├── login.action               │
│  ├── products.loader      │  ├── cart.action                │
│  ├── cart.loader          │  └── checkout.action            │
│  └── orders.loader        │                                  │
├─────────────────────────────────────────────────────────────┤
│                 Client State (Zustand)                       │
│  ├── useAuthStore    (user session)                         │
│  ├── useCartStore    (optimistic cart updates)              │
│  ├── useAccountStore (B2B multi-account context)            │
│  └── useSearchStore  (search filters)                       │
├─────────────────────────────────────────────────────────────┤
│                    External Services                         │
│  ├── Skutally Storefront REST API (products, orders, auth)  │
│  ├── Stripe               (payments)                        │
│  ├── Intercom             (customer support)                │
│  └── Google Maps          (address autocomplete)            │
└─────────────────────────────────────────────────────────────┘
```

### Skutally REST API and versioning

The storefront calls the signed **Skutally Storefront REST API**. The client is
`app/lib/rest/client.server.ts` — server-only, because it signs every request with the storefront's
signing secret. `SKUTALLY_API_KEY` / `SKUTALLY_API_SECRET_KEY` must hold a **storefront** key +
secret pair, created in the backoffice under Settings > Account > Storefronts (the secret is shown
once, at creation). An account-level key pair gets 401 on every call. Loaders and actions call the
functions in `app/lib/rest/api.server.ts` (`getCart(api)`, `placeOrder(api, {...})`, made with
`createApiClient(request)`), or `restRequest(method, path, options)` for a call that has none; never
build or sign a request by hand. Each api.server call answers `{ data, error }`: return `error` under
`apiError` and `ApiErrorProvider` shows it.

The API is **versioned in the path** (today `/storefront/v1`). The version is a single configured
value, not something you repeat at call sites.

- **Never hardcode a version in a call.** Call `restRequest("GET", "/products")`, not
  `"/storefront/v1/products"`. The version lives in the base URL that `getRestApiUrl()` builds, so
  call sites stay version-free and the whole app moves versions in one place.
- **The base URL is the API root; the version is composed onto it.** `SKUTALLY_REST_API_URL` is the
  root and is required outside development. Keep the version out of the stored URL so bumping the
  version touches one setting.
- **One version is pinned at a time.** A page reads one version's response shape. Do not mix shapes
  across a page.
- **The version is already a composable segment.** `restRequest` takes an optional `version`
  (default `SKUTALLY_REST_API_VERSION`, else `v1`). Pass `{ version: "v2" }` to move one call during
  a migration window, or change `SKUTALLY_REST_API_VERSION` to flip the whole app. When a new
  version ships, update only the loaders whose response shape changed. The request signature already
  covers the full versioned path, so versioning needs no change to signing.

See `docs/api-docs/storefront-rest/conventions.md` in the `skutally` repo for the versioning,
deprecation and sunset rules the server enforces.

### Branding

The API serves no branding and no store name: `GET /store` carries neither, and
the content-blocks endpoint does not exist. A storefront's look lives in this
repository, which is the point of forking it.

The chain is `app/brand.config.ts` -> `createBrandConfig()` in
`app/lib/brand/config.ts` -> the root loader -> header, titles, SEO, favicon,
theme-color and the PWA manifest. Five values are configurable: `name`, `logo`,
`favicon`, `colors` (a primary/secondary pair per theme mode, read as
`THEME_COLORS`) and `topBanner` (plain text above the header, or null). Every
store-specific value lives in that one file, so a fork never edits shared code
to rebrand. There is no environment override: one copy of this code serves one
store, and a second store is a second repository or branch.

`pnpm quickstart` (`scripts/quickstart.mjs`) writes the `brand` block of that
file, the assets in `public/brand/` and `.env` from a store's answers. It owns
the secrets: the `/quickstart` agent command (`.claude/commands`,
`.cursor/commands`) only guides the person through it, and must never ask for,
read or print the key, the signing secret or `.env`.

Settings that are not about the look live in `app/general.config.ts`, read where
they are used. Today that is `shippingEnabled`: the API serves no store-level
shipping flag, so `toAccount` in `app/lib/rest/adapters.ts` reads it from
here.

Everything else about the look is the shared design system, not per-store config:
fonts, radius and the default mode are `THEME_DEFAULTS` in
`app/lib/brand/config.ts`, and per-mode logo art is `createBrandConfig`. The top
banner, which used to be a backend content block, is rendered by
`app/components/layout/top-banner.tsx` as plain text from `brand.topBanner`.
`public/brand/README.md` is the customer-facing version of this.

### Session Management

- JWT stored in HTTP-only cookies
- Rolling sessions refresh once per day (365-day expiration)
- Backend issues JWTs without expiration; frontend controls session lifetime

## Key Features

### Authentication

- Passwordless flow via email verification codes
- Routes: `/login`, `/signup`, `/verify/$email`
- Session stored in HTTP-only cookies

```
Flow: Email → 6-digit code → JWT → Cookie
```

### Cart

- **Store**: `app/lib/stores/cart.ts`
- **Hooks**: `app/lib/hooks/useCartActions.ts`, `useCartSync.ts`
- **API**: `app/routes/api.cart.tsx`
- Optimistic updates with backend sync
- Multi-location inventory support

### Checkout

- **Fulfillment types**: `pick_up` | `ship`
- **Routes**: `/cart`, `/checkout`
- Stripe integration for payments
- Address selection with Google Maps autocomplete

### Account Switching (B2B)

Users with multiple company accounts can switch without logging out:

- **Component**: `app/components/features/account-switcher.tsx`
- **API**: `app/routes/api.account.switch.tsx`
- Cart clears on account switch
- Branding does NOT change: it is local to this storefront, not per account (see Branding below)

### Orders

- Sales orders with status filtering
- Draft orders (quotes) with status: `draft` | `sent` | `expired` | `archived` | `ordered`
- Routes: `/orders`, `/orders/$number`

## Agent Skills

### Global Skills (from skills.sh)

Install popular skills globally:

```bash
npx skills add vercel-labs/agent-skills
```

Global skills are stored in `~/.cursor/skills/` (Cursor) or `~/.claude/skills/` (Claude Code).

### Project Skills (.agents/skills/)

Project-specific skills are version-controlled in `.agents/skills/`:

| Skill | Trigger | Purpose |
|-------|---------|---------|
| `web-design-guidelines` | "review my UI" | UI compliance review |

## Testing

- Check test plans before implementing: `docs/test-plans/`
- Use template for new test plans: `docs/test-plans/_template.md`
- Run manual tests following step-by-step tables in test plans
- Verify API calls in browser DevTools Network tab

## Detailed Documentation

| Doc | Purpose |
|-----|---------|
| [docs/architecture.md](docs/architecture.md) | Full system architecture, API integration, design system |
| [docs/component-patterns.md](docs/component-patterns.md) | shadcn/ui built-in behaviors to avoid duplication |
| [docs/bounties/](docs/bounties/) | Future feature specifications |
| [docs/test-plans/](docs/test-plans/) | Manual test plans |
| [docs/troubleshooting/](docs/troubleshooting/) | Known issues and workarounds |

## Common Pitfalls

1. **Don't add custom checkmarks to SelectItem** - shadcn/ui includes them via Radix `ItemIndicator`
2. **Don't add chevrons to AccordionTrigger** - Built-in with rotation animation
3. **Don't use Lucide icons in features** - Use `@phosphor-icons/react`
4. **Don't use Inter/Roboto fonts** - Use Clash Display + Archivo
5. **Don't forget to clear all stores on logout** - Auth, Cart, AND Account stores

## PR Guidelines

- Run `pnpm typecheck` and `pnpm lint` before committing
- Follow existing patterns in the codebase
- Update test plans if behavior changes
- Document new known issues in `docs/troubleshooting/`
