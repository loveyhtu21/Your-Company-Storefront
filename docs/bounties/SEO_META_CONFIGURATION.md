# SEO & Meta Configuration

## Overview

Enable per-tenant SEO configuration including site title, meta description, Open Graph images, and analytics tracking IDs.

## Current State

- No dynamic meta tags per tenant
- `<Meta />` component in root.tsx with no tenant data
- No Open Graph or Twitter card support
- No analytics integration

## Proposed Implementation

### 1. SEO Configuration Types

```typescript
// app/lib/brand/seo.ts
export interface BrandSEO {
  // Basic meta
  siteTitle: string;           // Browser tab title
  siteDescription: string;     // Meta description (max 160 chars)
  keywords: string[];          // Meta keywords (optional)
  
  // Open Graph
  ogTitle: string | null;      // Falls back to siteTitle
  ogDescription: string | null; // Falls back to siteDescription
  ogImage: string | null;      // Social sharing image (1200x630)
  ogType: "website" | "product" | "article";
  
  // Twitter
  twitterHandle: string | null; // @username
  twitterCardType: "summary" | "summary_large_image";
  
  // Analytics & Tracking
  googleAnalyticsId: string | null;    // GA4: G-XXXXXXXXXX
  googleTagManagerId: string | null;   // GTM-XXXXXXX
  facebookPixelId: string | null;      // 15 digit number
  
  // Verification
  googleSiteVerification: string | null;
  
  // Robots
  noIndex: boolean;  // Prevent search indexing
}

export const DEFAULT_SEO: BrandSEO = {
  siteTitle: "Skutally Store",
  siteDescription: "Shop our curated selection of products",
  keywords: [],
  ogTitle: null,
  ogDescription: null,
  ogImage: null,
  ogType: "website",
  twitterHandle: null,
  twitterCardType: "summary_large_image",
  googleAnalyticsId: null,
  googleTagManagerId: null,
  facebookPixelId: null,
  googleSiteVerification: null,
  noIndex: false,
};
```

### 2. Meta Function Export

```tsx
// app/root.tsx
import type { MetaFunction } from "react-router";

export const meta: MetaFunction<typeof loader> = ({ data }) => {
  if (!data) return [];
  
  const { brandConfig } = data;
  const seo = brandConfig.seo || DEFAULT_SEO;
  
  const meta = [
    { title: seo.siteTitle },
    { name: "description", content: seo.siteDescription },
  ];
  
  // Keywords (if provided)
  if (seo.keywords?.length) {
    meta.push({ name: "keywords", content: seo.keywords.join(", ") });
  }
  
  // Open Graph
  meta.push(
    { property: "og:title", content: seo.ogTitle || seo.siteTitle },
    { property: "og:description", content: seo.ogDescription || seo.siteDescription },
    { property: "og:type", content: seo.ogType },
  );
  
  if (seo.ogImage) {
    meta.push(
      { property: "og:image", content: seo.ogImage },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
    );
  }
  
  // Twitter Card
  meta.push(
    { name: "twitter:card", content: seo.twitterCardType },
    { name: "twitter:title", content: seo.ogTitle || seo.siteTitle },
    { name: "twitter:description", content: seo.ogDescription || seo.siteDescription },
  );
  
  if (seo.twitterHandle) {
    meta.push({ name: "twitter:site", content: seo.twitterHandle });
  }
  
  if (seo.ogImage) {
    meta.push({ name: "twitter:image", content: seo.ogImage });
  }
  
  // Google verification
  if (seo.googleSiteVerification) {
    meta.push({ name: "google-site-verification", content: seo.googleSiteVerification });
  }
  
  // Robots
  if (seo.noIndex) {
    meta.push({ name: "robots", content: "noindex, nofollow" });
  }
  
  return meta;
};
```

### 3. Analytics Scripts

```tsx
// app/components/analytics/google-analytics.tsx
export function GoogleAnalytics({ measurementId }: { measurementId: string }) {
  return (
    <>
      <script
        async
        src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`}
      />
      <script
        dangerouslySetInnerHTML={{
          __html: `
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${measurementId}');
          `,
        }}
      />
    </>
  );
}

// app/components/analytics/facebook-pixel.tsx
export function FacebookPixel({ pixelId }: { pixelId: string }) {
  return (
    <script
      dangerouslySetInnerHTML={{
        __html: `
          !function(f,b,e,v,n,t,s)
          {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
          n.callMethod.apply(n,arguments):n.queue.push(arguments)};
          if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
          n.queue=[];t=b.createElement(e);t.async=!0;
          t.src=v;s=b.getElementsByTagName(e)[0];
          s.parentNode.insertBefore(t,s)}(window, document,'script',
          'https://connect.facebook.net/en_US/fbevents.js');
          fbq('init', '${pixelId}');
          fbq('track', 'PageView');
        `,
      }}
    />
  );
}
```

### 4. Inject Analytics in Root

```tsx
// app/root.tsx
export function Layout({ children }: { children: React.ReactNode }) {
  const data = useRouteLoaderData<typeof loader>("root");
  const seo = data?.brandConfig?.seo;
  
  return (
    <html>
      <head>
        {/* Analytics - only in production */}
        {process.env.NODE_ENV === "production" && (
          <>
            {seo?.googleAnalyticsId && (
              <GoogleAnalytics measurementId={seo.googleAnalyticsId} />
            )}
            {seo?.facebookPixelId && (
              <FacebookPixel pixelId={seo.facebookPixelId} />
            )}
          </>
        )}
        {/* ... */}
      </head>
      {/* ... */}
    </html>
  );
}
```

### 5. Page-Level Meta Override

```tsx
// app/routes/products.$id.tsx
export const meta: MetaFunction<typeof loader> = ({ data, matches }) => {
  const rootData = matches.find((m) => m.id === "root")?.data;
  const seo = rootData?.brandConfig?.seo;
  const product = data?.product;
  
  if (!product) {
    return [{ title: "Product Not Found" }];
  }
  
  return [
    { title: `${product.title} | ${seo?.siteTitle || "Store"}` },
    { name: "description", content: product.description?.slice(0, 160) },
    { property: "og:title", content: product.title },
    { property: "og:image", content: product.imageUrl },
    { property: "og:type", content: "product" },
    { property: "product:price:amount", content: product.price.toString() },
    { property: "product:price:currency", content: "USD" },
  ];
};
```

## Files to Create

- `app/lib/brand/seo.ts` - SEO types and defaults
- `app/components/analytics/google-analytics.tsx` - GA component
- `app/components/analytics/facebook-pixel.tsx` - FB Pixel component

## Files to Modify

- `app/lib/brand/config.ts` - Add SEO to BrandConfig
- `app/root.tsx` - Meta function and analytics injection
- `app/routes/*.tsx` - Page-level meta overrides

## Benefits

- Better search engine visibility
- Social sharing optimization
- Analytics per tenant
- Easy verification setup

## Complexity

**Low** - Mostly frontend configuration

## Status

**Proposed** - Can be implemented incrementally
