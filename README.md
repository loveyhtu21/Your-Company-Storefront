# Skutally Storefront Template

An open-source, production-ready web storefront template powered by the Skutally Storefront REST API. 

Fork it, customize it, and deploy it as your e-commerce storefront. Or use it as a reference to build your own. It reads all product, cart, checkout, and order data through the signed [Storefront REST API](https://docs.skutally.com) and ships no business logic of its own — everything is driven by your Skutally backoffice configuration.

Built with React Router 7 (SSR), TypeScript and Tailwind CSS. MIT licensed.

## How it works

This template is a **web storefront** that connects to your Skutally account via the Storefront REST API. It:

- Reads your product catalog from all your store locations
- Lets shoppers browse products, add them to a cart, and check out
- Accesses inventory across all your locations and ships from wherever stock is available
- Tracks orders with real-time status updates
- Requires a **Storefront API credential** (created in the Skutally backoffice)

This is **one way** to build a customer-facing shopping experience on Skutally. You can:
- **Use this template as-is:** Fork it, customize the colors and branding, deploy it
- **Use it as reference:** Read the code to understand the API patterns and build your own storefront
- **Copy patterns into your existing site:** Integrate the API client and components into a project you already have

---

## Before you start

Three one-time steps:

1. **Install tools.** You need Node 24 or later and pnpm. Install [Node 24+](https://nodejs.org), then `corepack enable` to get pnpm.

2. **Create a storefront in the backoffice.** In Skutally, open **Settings → Storefront Settings → Storefronts** and choose **New storefront**. Set Type to `Web`, fill in a Storefront URL (where shoppers will reach this store), and leave IP allowlist `Off` for now. **Copy the API key and signing secret immediately** — the secret is shown only once. Keep them somewhere safe (a password manager works); you will not paste them here (the script hides them).

3. **Fork or clone this repository.** Use GitHub's Fork button, or click **Use this template**, or run `git clone https://github.com/Skutally/skutally-storefront-template`.

## Set up your storefront

### Automated setup: `pnpm quickstart` (recommended)

From your local copy, run:

```bash
pnpm quickstart
```

The script guides you through setup step by step. It asks for your brand and API credentials, checks them with a live API call **before writing anything**, then sets up your storefront and starts it at http://localhost:5173.

**What the script asks for:**

| Step | Asks | Hides typing? | Example |
|------|------|---------------|---------|
| 1 | Your company name | No | "Your Company Name" |
| 2 | Logo file path (SVG or PNG) | No | `/path/to/logo.svg` |
| 3 | Dark-mode logo file path (optional; Enter reuses the light logo) | No | `/path/to/logo-dark.svg` |
| 4 | Favicon file path (SVG, PNG, or ICO) | No | `/path/to/favicon.ico` |
| 5 | Banner text (or `none` to hide) | No | "Free shipping on orders over $50" |
| 6 | API address | No | `https://api.skutally.com/storefront` |
| 7 | Storefront API key | **Yes** | (hidden) |
| 8 | Storefront signing secret | **Yes** | (hidden) |

Brand colors are not asked: your store starts on the shipped palette, which reads well in both light and dark mode. Change them any time in `app/brand.config.ts` — see [Customizing your brand](#customizing-your-brand-after-setup).

**What it writes for you:**

- **`app/brand.config.ts`** — your storefront's name, colors, banner, and paths to logo/favicon
- **`public/brand/`** — copies of your logo and favicon files
- **`.env`** (readable only by you, never committed) — your API credentials and a generated `SESSION_SECRET`
- **Creates a `production` branch** — your storefront's changes live here; `main`/`master` stays clean for pulling updates later

Then it installs dependencies and starts your storefront.

**When to run it again:**

Change your branding, colors, or API credentials anytime: `pnpm quickstart` again. Press Enter at any question to keep the current value.

It also connects your repository to this template, so [`pnpm sync`](#updating-your-storefront) can pull released updates later.

**Important:** Secrets (API key, signing secret) are typed into the script and saved only in `.env`. Never paste them into a chat with an AI or anywhere else. If you use Claude Code or Cursor, the `/quickstart` command helps with the parts an AI can help with (logos, colors, error messages) while keeping secrets safe.

Options: `pnpm quickstart --help` lists available flags.

### Manual setup (if you prefer not to run a script)

```bash
pnpm install
cp .env.example .env     # then edit this file (see below)
cp app/brand.config.ts app/brand.config.ts.bak  # backup
# Edit app/brand.config.ts and app/general.config.ts (see sections below)
# Copy your logo and favicon to public/brand/
pnpm dev                 # http://localhost:5173
```

This approach requires you to edit files by hand instead of answering questions. Use it if you prefer to avoid interactive scripts.

A fresh copy (before any edits) renders as **Your Company Name** with a placeholder logo and banner. That is deliberate: it works end to end before you brand it, and visibly asks to be customized.

## 1. Get your API credentials

In the Skutally backoffice, open **Settings → Storefront Settings → Storefronts** and choose **New storefront**. Each deployment gets its own storefront, so a leaked key is scoped to one.

Fill in:

| Field | What to put |
|---|---|
| **Internal name** | A label to tell your storefronts apart, like `Web` or `iOS app`. Shoppers never see it |
| **Type** | `Web` for this storefront. A web storefront can restrict its key to its servers' addresses, an app cannot |
| **Storefront URL** | Where shoppers reach this storefront. Payment links and order emails for its orders point here, so a wrong value sends customers nowhere |
| **IP allowlist** | Leave `Off` to start. See [Locking the key to your servers](#locking-the-key-to-your-servers) |

**Copy the API key and signing secret immediately.** They are shown once, right after you create the storefront. If you lose the secret, **Regenerate keys** issues a new pair, and the old pair stops working at once.

> **Do not use the key on Settings → Storefront Settings → General.** That page also shows a "Storefront API key" and "Storefront API signing secret", but those are account level and the Storefront REST API answers `401 unauthorized` to them on every call. You need the per storefront pair from the screen above.

## 2. Fill in `.env`

### Connecting to your storefront

| Variable | Required | What it is |
|---|---|---|
| `SKUTALLY_REST_API_URL` | Yes | Base URL up to the version, e.g. `https://your-store.skutally.com/storefront` |
| `SKUTALLY_REST_API_VERSION` | No | Defaults to `v1` |
| `SKUTALLY_API_KEY` | Yes | Your storefront's API key |
| `SKUTALLY_API_SECRET_KEY` | Yes | Your storefront's signing secret. **Server side only, never expose it** |
| `SESSION_SECRET` | Yes | 32+ chars. `openssl rand -base64 32` |

### Branding

Your store's whole look lives in one file, `app/brand.config.ts`: its name, logo, favicon, colors and the banner above the header:

```ts
export const brand: BrandDefinition = {
  name: "Your Company Name",
  logo: "/brand/logo.svg",
  logoDark: "/brand/logo-dark.svg", // null to use the one logo in both modes
  favicon: "/brand/favicon.svg",
  colors: {
    light: { primary: "#1a5c57", secondary: "#696969" },
    dark: { primary: "#f5c518", secondary: "#94A3B8" },
  },
  topBanner: "Free shipping on orders over $50", // null hides the banner
};
```

`colors` sets buttons, links and highlights for each theme mode. `topBanner` is plain text, shown exactly as written. `logoDark` is for a logo that is hard to read on a dark header; the header swaps it in when dark mode is on.

Replace the placeholder files in `public/brand/` with your own. See [`public/brand/README.md`](public/brand/README.md).

One store per copy of this code: the branding is committed, so a second store means a second repository or branch with its own `app/brand.config.ts`.

### General settings

How your storefront trades, as opposed to how it looks, lives in `app/general.config.ts`:

```ts
export const general: GeneralDefinition = {
  shippingEnabled: true,
};
```

| Setting | What it does |
|---|---|
| `shippingEnabled` | Whether the storefront offers shipping at checkout. Set it to `false` and every order is pick-up. Whether a particular cart can ship still comes from the API. |

Nothing to set in the environment, and nothing in the backoffice: the API serves no store-level shipping flag. Like the branding, these values are committed, one store per copy.

### Optional services

| Variable | Needed for |
|---|---|
| `VITE_GOOGLE_MAPS_API_KEY` | Address autocomplete and the checkout map |
| `GOOGLE_RECAPTCHA_SECRET_KEY`, `VITE_GOOGLE_RECAPTCHA_SITE_KEY` | Sign-up protection. See [Setting up reCAPTCHA](docs/recaptcha-setup.md) |
| `VITE_INTERCOM_APP_ID`, `INTERCOM_IDENTITY_SECRET` | The Intercom support widget. The secret signs the logged in shopper's identity |

Card payments need no key here. Which processor a store uses, and the Stripe publishable key when it is Stripe, come from the API with the rest of the store settings. Set them in the backoffice under **Settings → Storefront Settings → General**.

## 3. Locking the key to your servers

Each storefront carries its own **IP allowlist**, on the same screen as its keys. A web storefront calls the API from your servers, so their addresses are the only ones that ever need to work.

| Mode | What it does |
|---|---|
| `Off` | Any address may use the key |
| `Report only` | Unlisted addresses are logged and still allowed |
| `Enforce` | Unlisted addresses are refused with `ip_not_allowed` |

Start on **Report only**, check your logs for a day, then switch to **Enforce** once the list matches what you see. Going straight to Enforce takes the storefront down if you missed an address. Leave it `Off` for an app storefront, because phones have no fixed address.

## 4. Check it works

Start the dev server and open the root. You should see your catalog. If instead you see an error:

| Symptom | Cause |
|---|---|
| Everything 401s | The key is unknown, archived or regenerated, or it is the account level key from **Storefront Settings → General** rather than the per storefront one |
| `invalid_signature` | Wrong secret, or a proxy rewrote the path. The path is part of what is signed |
| `ip_not_allowed` | That storefront is on **Enforce** and this server is not on its list |
| Store shows "Your Company Name" | Branding not set yet, see step 2 |
| Payment links point nowhere | **Storefront URL** is blank on this storefront, see step 1 |

## Customizing your brand after setup

After `pnpm quickstart` or manual setup, you can edit these files to change your storefront's look and feel:

### Colors

Edit the `colors` in `app/brand.config.ts`:

```ts
colors: {
  light: { primary: "#2563eb", secondary: "#64748b" },  // Light mode: dark blue, gray
  dark: { primary: "#fbbf24", secondary: "#cbd5e1" },   // Dark mode: gold, light gray
}
```

Pick colors that contrast well on their backgrounds:
- **Light mode:** Use darker colors (at least 4.5:1 contrast against white text)
- **Dark mode:** Use brighter colors (at least 4.5:1 contrast against dark backgrounds)

Primary colors are used for buttons, links, and highlights. Secondary colors are used for muted accents and disabled states.

### Store name

Change `name` in `app/brand.config.ts`:

```ts
name: "Your new store name",
```

The name appears in the browser tab, in SEO tags, and when there is no logo to show.

### Banner above the header

Change `topBanner` in `app/brand.config.ts`:

```ts
topBanner: "Free shipping on orders over $50",  // Shows a banner with this text
topBanner: "👋 Welcome to our store",            // Any plain text, shows exactly as typed
topBanner: null,                                 // Hides the banner
```

The banner is plain text. HTML tags (like `<b>`) are shown as typed, not interpreted.

### Logo and favicon

Replace files in `public/brand/`:
- `logo.svg` or `logo.png` — shown in the header (replace the file, then refresh your browser)
- `logo-dark.svg` — optional dark-mode logo, swapped in when dark mode is on
- `favicon.svg`, `favicon.png`, or `favicon.ico` — shown in the browser tab

Then update the paths in `app/brand.config.ts`:

```ts
logo: "/brand/logo.svg",          // or .png, .jpg, .jpeg, .webp
logoDark: "/brand/logo-dark.svg", // or null to use the one logo in both modes
favicon: "/brand/favicon.svg",    // or .png, .ico
```

For details on size, format, and design recommendations, see [`public/brand/README.md`](public/brand/README.md).

### After you edit

Changes to `app/brand.config.ts` show up instantly when `pnpm dev` is running (hot reload). For logo/favicon changes, refresh your browser.

When you are happy, commit your changes:

```bash
git add app/brand.config.ts public/brand
git commit -m "Brand the store as [your storefront name]"
```

## Updating your storefront

We ship improvements as numbered [releases](https://github.com/Skutally/skutally-storefront-template/releases) (`v1.1.0`, `v1.2.0`, …). Each release says what changed. To bring one into your storefront:

```bash
pnpm sync
```

It fetches the latest release, merges it into a new `update/v1.2.0` branch, and tells you what to do next: push the branch and open a pull request into your own `production`, review it, merge, deploy. Your branding is never touched — releases do not change the values you committed in `app/brand.config.ts`.

```
this template:   v1.1.0 ──── v1.2.0            (our releases)
                                │ pnpm sync
your repo:   production ── update/v1.2.0 ──PR──▶ production
```

If a release changes a file you customized, the script lists the conflicting files and how to resolve or back out. `pnpm sync --list` shows which releases you are behind without merging anything.

The first connection between your repository and the template is set up by `pnpm quickstart`; `pnpm sync` sets it up itself if needed, so either order works.

## Commands

```bash
pnpm quickstart  # first-time setup: branch, branding, .env, start (see above)
pnpm sync        # pull the latest released template update into an update branch
pnpm dev         # dev server with HMR, port 5173
pnpm build       # production build
pnpm preview     # build, then serve it locally
pnpm deploy      # build, then wrangler deploy
pnpm typecheck   # wrangler types + React Router typegen + tsc
pnpm cf-typegen  # regenerate worker-configuration.d.ts on its own
```

Port 5173 busy means a previous dev server is still running. `lsof -ti:5173 | xargs kill` and start again, rather than letting Vite drift to 5174.

## Deploying

`pnpm build` produces a **Cloudflare Worker**:

```
build/
├── client/    # static assets
└── server/    # the Worker, plus the wrangler.json it is deployed with
```

Deploy it with:

```bash
pnpm deploy     # build, then wrangler deploy
```

`wrangler.jsonc` deliberately carries no store specific values, so nothing identifying your storefront is committed and a fork never inherits someone else's API. Set `SKUTALLY_REST_API_URL`, `SKUTALLY_API_KEY`, `SKUTALLY_API_SECRET_KEY` and `SESSION_SECRET` on the Worker itself, under **Settings → Variables and Secrets** in the Cloudflare dashboard, or with `wrangler secret put`.

These survive every deploy because `wrangler.jsonc` sets `"keep_vars": true`. Without it, each `wrangler deploy`, including the automatic build Cloudflare runs after a merge, would delete every plain-text **Variable** added in the dashboard and keep only the `vars` listed in `wrangler.jsonc`. Keep that line if you edit the file. `SKUTALLY_REST_API_URL` is the REST root, for example `https://your-store-host/storefront`, not the old `/graphql_storefront` address.

Each deployment needs its **own** storefront key, so one leaking never affects another.

### Local secrets

`pnpm dev` reads `.env`, which is all you need to run locally.

Wrangler also reads `.dev.vars`, the Cloudflare convention for local secrets. Both files are gitignored. Keep your key and signing secret out of anything you commit, and note that `pnpm build` copies `.dev.vars` into `build/`, so do not publish that directory either.

## Going live

| Check | Why |
|---|---|
| This deployment has its own storefront in the backoffice | A key identifies one storefront, so a leak is scoped to one |
| Its key and secret are the **per storefront** pair | The account level pair on **Storefront Settings → General** answers 401 |
| Its key and secret are set on the Worker, not committed | The secret signs every request |
| The store does not say **Your Company Name** | Branding is set in `app/brand.config.ts` |
| **Storefront URL** is set on this storefront | Payment links and order emails are built from it, and point nowhere without it |
| `SESSION_SECRET` is a real secret | Not the example value |
| The IP allowlist is on **Enforce**, with this server listed | Only after **Report only** has shown you the full list |

## Learn more

- [Storefront REST API reference](https://docs.skutally.com) — endpoints, resources, authentication, rate limits
- [`public/brand/README.md`](public/brand/README.md) — branding in depth, including what is code rather than config
- [`AGENTS.md`](AGENTS.md) — architecture and conventions for anyone working on this codebase

## License

The code is released under the [MIT License](LICENSE), copyright Skutally. Use it, change it, and run it for your own store, including commercially. You do not have to publish your changes.

Two things the license does not cover.

**The Skutally name and logo.** These are trademarks, and a copyright license grants no right to use them. Your store ships under your own name and logo. See [TRADEMARK.md](TRADEMARK.md) for where the line falls, and [Branding](#branding) for how to change them.

**Access to the Skutally API.** This is the front end only. Everything it shows comes through the Storefront REST API, which needs a Skutally account and your own storefront key and secret. Those are covered by your agreement with Skutally, not by this license. The code being MIT does not by itself entitle anyone to use the API.

Contributions back to this repository are accepted under the MIT License as well, see [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, see [SECURITY.md](SECURITY.md).
