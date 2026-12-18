import { ThemeProvider } from "next-themes";
import { Agentation } from "agentation";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLoaderData,
  useRouteLoaderData,
} from "react-router";

import type { Route } from "./+types/root";
import "./app.css";
import { Toaster } from "~/components/ui/sonner";
import { createSession, destroySession, getSession, refreshSession, shouldRefreshSession } from "~/lib/session.server";
import { AuthSync } from "~/components/auth-sync";
import { AccountSync } from "~/components/account-sync";
import { CartSyncProvider } from "~/components/cart-sync";
import { CartProvider, BrandProvider } from "~/components/providers";
import { Intercom } from "~/components/intercom";
import { NavigationProgress } from "~/components/navigation-progress";
import { ApiErrorProvider } from "~/components/api-error-provider";
import { generateIntercomUserHash, getIntercomAppId } from "~/lib/intercom.server";
import { fetchAccount } from "~/lib/rest/store.server";
import { shopperRequest } from "~/lib/rest/shopper.server";
import { toMe } from "~/lib/rest/adapters";
import type { RestMe } from "~/lib/rest/types";
import type { SessionData } from "~/lib/session.server";
import { brand } from "~/brand.config";
import { createBrandConfig, generateBrandCssVariables } from "~/lib/brand";
import { getCacheControlHeader } from "~/lib/brand/cache.server";
import { data } from "react-router";

// Build a tenant-specific favicon on the fly: a brand-colored square with the
// first letter of the store name in white. Used as the favicon fallback when
// the backend doesn't provide a dedicated `faviconUrl` — readable at 16×16
// (unlike a horizontal wordmark logo) AND brand-correct (unlike the static
// /favicon.ico which carries the codebase author's brand).
// Encoded as a data URL so it works server-side with no extra HTTP request.
function buildLetterFavicon(name: string, primaryColor: string): string {
  const firstChar = (name?.trim().charAt(0) || "S").toUpperCase();
  // Escape the few characters that could break SVG text content
  const safeChar = firstChar.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="${primaryColor}"/><text x="16" y="22" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="20" font-weight="700" fill="#000" text-anchor="middle">${safeChar}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// Root-level SEO metadata, emitted only on the homepage ("/"). Two schemas:
//
// 1. Organization — feeds Google's knowledge graph. When users search the
//    brand name directly, Google can display a sidebar card with the store
//    name + logo (the "knowledge panel").
//
// 2. WebSite + SearchAction — enables the "sitelinks search box" in Google
//    SERPs. When a search result is shown for the brand, users get an
//    inline search field that submits directly to /products?q=… without
//    leaving Google.
//
// Why homepage-only: per schema.org guidelines, Organization and WebSite
// should be declared once on the canonical entry point. Repeating them on
// every page would dilute the signal.
export function meta({ data, location }: Route.MetaArgs) {
  const storeName = data?.brandConfig?.name || "Storefront";
  const logoUrl = data?.brandConfig?.logoUrl || null;
  const tags: any[] = [];

  if (location?.pathname === "/") {
    const organizationJsonLd: any = {
      "@context": "https://schema.org/",
      "@type": "Organization",
      name: storeName,
    };
    if (logoUrl) organizationJsonLd.logo = logoUrl;
    tags.push({ "script:ld+json": organizationJsonLd });

    tags.push({
      "script:ld+json": {
        "@context": "https://schema.org/",
        "@type": "WebSite",
        name: storeName,
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: "/products?q={search_term_string}",
          },
          "query-input": "required name=search_term_string",
        },
      },
    });
  }

  return tags;
}

export const links: Route.LinksFunction = () => [
  // Preconnect to font CDNs
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  // Geist + Geist Mono from Google Fonts (shadcn-style)
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Geist:wght@100..900&family=Geist+Mono:wght@100..900&display=swap",
  },
];

// Prevent root loader from re-running when only search params change (e.g., filters)
// Root data (account, locations, makes) is static and doesn't depend on query params
export function shouldRevalidate({ currentUrl, nextUrl, formMethod, defaultShouldRevalidate }: {
  currentUrl: URL;
  nextUrl: URL;
  formMethod?: string;
  defaultShouldRevalidate: boolean;
}) {
  // Always revalidate after form submissions so fresh user data propagates (e.g., profile updates)
  if (formMethod && formMethod !== "GET") {
    return true;
  }
  // Only skip revalidation for in-page search param changes (e.g., product filters).
  // Allow explicit revalidation (useRevalidator) where currentUrl and nextUrl are identical.
  if (currentUrl.pathname === nextUrl.pathname && currentUrl.search !== nextUrl.search) {
    return false;
  }
  return defaultShouldRevalidate;
}

export async function loader({ request }: Route.LoaderArgs) {
  const session = await getSession(request);
  const user = session?.user || null;
  let isAuthenticated = !!user;

  // Generate Intercom user hash for Identity Verification (if user is logged in)
  const intercomUserHash = user ? generateIntercomUserHash(user.id) : null;

  // Branding is local: the look comes from app/brand.config.ts (plus the
  // assets in public/brand/), never from the API.
  const brandConfig = createBrandConfig();
  // The REST API serves no content blocks (GET /content-blocks is gone), so
  // the top banner text is part of the brand: `topBanner` in
  // app/brand.config.ts, null to hide it.
  const topBanner = brand.topBanner;

  let locations: Array<{ id: string; name: string }> = [];
  let activeCustomer = null;
  let originalUser = null;
  let activeContactId = session?.activeContactId || null;

  // Session after a REST token refresh, to save in the cookie.
  let updatedSession: SessionData | null = null;
  // Set when the session is dead (refresh exhausted, reuse revoked): the cookie
  // is cleared so the shopper reads as signed out, not a shell whose every
  // authenticated call fails.
  let deadSession = false;

  // Storefront settings come from the Storefront REST API (GET /storefront); they are
  // the same for every shopper of the store.
  const accountResult = await fetchAccount();

  if (accountResult.error) {
    console.error("[root.tsx] Failed to fetch store settings:", accountResult.error);
  } else {
    const account = accountResult.account;

    // Extract locations for child routes (products page, etc.)
    locations = account?.locations || [];

    // Fetch full customer data (including companyContacts) if authenticated:
    // GET /me with the REST session.
    if (isAuthenticated && session) {
      let me: ReturnType<typeof toMe> | null = null;
      let meError: unknown = null;

      const { result, updatedSession: refreshed } = await shopperRequest<RestMe>(session, "GET", "/me");
      updatedSession = refreshed;
      if (result.error) meError = result.error;
      else me = toMe(result.data);

      if (meError) {
        console.error("[root.tsx] Failed to fetch customer data:", meError);
        // A dead REST session reads as signed out, and the cookie is cleared.
        if (result.error?.code === "invalid_token" || result.error?.code === "no_rest_session") {
          deadSession = true;
          isAuthenticated = false;
          activeContactId = null;
        }
      } else {
        // Active customer is the one currently being acted as
        activeCustomer = me?.customer || null;

        // Determine the original user who logged in
        if (me?.contact?.customer) {
          // Acting as a company - original user is contact.customer
          originalUser = me.contact.customer;
        } else {
          // Personal account - original user is the same as active customer
          originalUser = activeCustomer;
        }
      }
    }
  }

  // Build response headers
  const headers: HeadersInit = {
    "Cache-Control": getCacheControlHeader("brand", isAuthenticated),
    Vary: "Accept-Encoding, Cookie",
  };

  // Tokens refreshed while loading: save them. Otherwise, rolling session:
  // refresh the session cookie once per day (not every request). This resets
  // the 365-day expiration timer while minimizing overhead.
  if (deadSession) {
    headers["Set-Cookie"] = await destroySession();
  } else if (updatedSession) {
    headers["Set-Cookie"] = await createSession(updatedSession);
  } else if (session && shouldRefreshSession(session)) {
    headers["Set-Cookie"] = await refreshSession(session);
  }

  // Return data with cache headers for CDN/browser caching
  // Brand config changes infrequently, so cache for 5 minutes with stale-while-revalidate
  return data(
    {
      user,
      activeCustomer,
      originalUser,
      activeContactId,
      brandConfig,
      locations,
      topBanner,
      intercomAppId: getIntercomAppId(),
      intercomUserHash,
    },
    { headers }
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  // Access loader data for brand CSS injection (may be null during error boundaries)
  const data = useRouteLoaderData<typeof loader>("root");
  const brandStyles = data?.brandConfig
    ? generateBrandCssVariables(data.brandConfig)
    : "";
  const themeClass = data?.brandConfig?.defaultTheme ?? "dark";
  // White-label branding: every tag below is per-tenant rather than hardcoded
  // so the browser tab, bookmark, address-bar color, and home-screen install
  // experience all reflect the active storefront, not the codebase author.
  const brandName = data?.brandConfig?.name || "Storefront";
  const brandPrimaryColor = data?.brandConfig?.primaryColor || "#000000";

  // Favicon resolution:
  // 1. Dedicated favicon from brand.config.ts (`favicon`)
  // 2. Generated first-letter avatar — brand name's first letter on a
  //    primary-color square. Always brand-correct, readable at any size.
  // No /favicon.ico fallback: it carries the codebase's brand, never right
  // for a white-label tenant.
  const generatedLetterFavicon = buildLetterFavicon(brandName, brandPrimaryColor);
  const brandFaviconUrl = data?.brandConfig?.faviconUrl || generatedLetterFavicon;
  const brandFaviconDarkUrl = data?.brandConfig?.faviconDarkUrl || null;
  const brandAppleTouchIconUrl =
    (data?.brandConfig as any)?.appleTouchIconUrl ||
    data?.brandConfig?.faviconUrl ||
    generatedLetterFavicon;

  return (
    <html lang="en" className={themeClass} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {/* favicon (browser tab icon) — brand.config.ts favicon, else generated first-letter SVG.
            When the brand config carries a dark-mode favicon, the browser picks the right
            one via the `media` query (Chrome / Edge / Safari 15+). */}
        {brandFaviconDarkUrl ? (
          <>
            <link rel="icon" href={brandFaviconUrl} media="(prefers-color-scheme: light)" />
            <link rel="icon" href={brandFaviconDarkUrl} media="(prefers-color-scheme: dark)" />
          </>
        ) : (
          <link rel="icon" href={brandFaviconUrl} />
        )}
        {/* iOS Add-to-Home-Screen icon (Safari ignores manifest.json) */}
        <link rel="apple-touch-icon" href={brandAppleTouchIconUrl} />
        {/* Android PWA manifest — dynamic per tenant, see routes/manifest[.]webmanifest.tsx */}
        <link rel="manifest" href="/manifest.webmanifest" />
        {/* iOS home-screen label (overrides <title> on installed PWAs) */}
        <meta name="apple-mobile-web-app-title" content={brandName} />
        <meta name="application-name" content={brandName} />
        {/* Tints the mobile browser address bar with the brand's primary color */}
        <meta name="theme-color" content={data?.brandConfig?.primaryColor || "#000000"} />
        <Meta />
        <Links />
        {/* Inject brand CSS variables AFTER Links to override base theme defaults */}
        {brandStyles && (
          <style dangerouslySetInnerHTML={{ __html: brandStyles }} />
        )}
        {/* reCAPTCHA v2 checkbox — render=explicit so we control when/where the widget appears */}
        {import.meta.env.VITE_GOOGLE_RECAPTCHA_SITE_KEY && (
          <script
            src="https://www.google.com/recaptcha/api.js?render=explicit"
            async
            defer
          />
        )}
      </head>
      <body className="min-h-screen bg-background font-sans antialiased">
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const {
    user,
    activeCustomer,
    originalUser,
    activeContactId,
    brandConfig,
    intercomAppId,
    intercomUserHash
  } = useLoaderData<typeof loader>();

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme={brandConfig.defaultTheme}
      enableSystem={false}
    >
      <BrandProvider config={brandConfig}>
        <CartProvider>
          <ApiErrorProvider>
            <NavigationProgress />
            {/* Sync auth state from server session */}
            <AuthSync user={user} />
            {/* Sync account data - original user (with companyContacts) + active customer */}
            <AccountSync
              originalUser={originalUser}
              activeCustomer={activeCustomer}
              activeContactId={activeContactId}
            />
            {/* Sync cart with server when authenticated */}
            <CartSyncProvider />
            {/* Intercom chat widget */}
            {intercomAppId && (
              <Intercom
                appId={intercomAppId}
                user={user}
                userHash={intercomUserHash}
              />
            )}
            <Outlet />
            <Toaster position="top-right" richColors />
            {import.meta.env.DEV && <Agentation />}
          </ApiErrorProvider>
        </CartProvider>
      </BrandProvider>
    </ThemeProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Oops!";
  let details = "An unexpected error occurred.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Error";
    details =
      error.status === 404
        ? "The requested page could not be found."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-4">
      <div className="text-center">
        <h1 className="text-6xl font-bold text-primary">{message}</h1>
        <p className="mt-4 text-lg text-muted-foreground">{details}</p>
        {stack && (
          <pre className="mt-8 max-w-2xl overflow-x-auto rounded-lg bg-card p-4 text-left text-sm">
            <code className="font-mono">{stack}</code>
          </pre>
        )}
      </div>
    </main>
  );
}
