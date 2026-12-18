# Content Customization

## Overview

Enable tenant-specific content blocks for homepage hero, announcement bars, footer links, and custom CSS overrides.

## Current State

- No content customization per tenant
- Homepage content is static
- Footer links are hardcoded
- No announcement bar

## Proposed Implementation

### 1. Content Configuration Types

```typescript
// app/lib/brand/content.ts
export interface FooterLink {
  label: string;
  url: string;
  external?: boolean;
}

export interface SocialLink {
  platform: "facebook" | "instagram" | "twitter" | "linkedin" | "tiktok" | "youtube";
  url: string;
}

export interface AnnouncementBar {
  message: string;
  linkText?: string;
  linkUrl?: string;
  backgroundColor?: string;
  textColor?: string;
  dismissible?: boolean;
}

export interface BrandContent {
  // Hero section
  heroTitle: string | null;
  heroSubtitle: string | null;
  heroImageUrl: string | null;
  heroCta: { text: string; url: string } | null;
  
  // Announcement bar
  announcement: AnnouncementBar | null;
  
  // Footer
  footerLinks: FooterLink[];
  socialLinks: SocialLink[];
  footerCopyright: string | null;
  
  // Legal pages
  termsUrl: string | null;
  privacyUrl: string | null;
  returnPolicyUrl: string | null;
  
  // Advanced
  customCss: string | null;  // Tenant CSS overrides
  customHeadHtml: string | null;  // Custom scripts/meta
}
```

### 2. Announcement Bar Component

```tsx
// app/components/layout/announcement-bar.tsx
import { X } from "@phosphor-icons/react";
import { useState } from "react";
import { useBrand } from "~/components/providers/brand-provider";

export function AnnouncementBar() {
  const brand = useBrand();
  const [dismissed, setDismissed] = useState(false);
  
  const announcement = brand.content?.announcement;
  if (!announcement || dismissed) return null;
  
  return (
    <div 
      className="relative flex items-center justify-center gap-2 px-4 py-2 text-sm"
      style={{ 
        backgroundColor: announcement.backgroundColor || "var(--primary)",
        color: announcement.textColor || "var(--primary-foreground)",
      }}
    >
      <span>{announcement.message}</span>
      {announcement.linkText && announcement.linkUrl && (
        <a href={announcement.linkUrl} className="underline font-medium">
          {announcement.linkText}
        </a>
      )}
      {announcement.dismissible && (
        <button 
          onClick={() => setDismissed(true)}
          className="absolute right-2 p-1 hover:opacity-70"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
```

### 3. Dynamic Footer

```tsx
// app/components/layout/footer.tsx
import { useBrand } from "~/components/providers/brand-provider";
import { 
  FacebookLogo, 
  InstagramLogo, 
  TwitterLogo, 
  LinkedinLogo 
} from "@phosphor-icons/react";

export function Footer() {
  const brand = useBrand();
  const { footerLinks, socialLinks, footerCopyright } = brand.content || {};
  
  return (
    <footer className="border-t bg-card">
      <div className="container py-8">
        <div className="flex flex-wrap justify-between gap-8">
          {/* Links */}
          <nav className="flex flex-wrap gap-6">
            {footerLinks?.map((link) => (
              <a 
                key={link.url} 
                href={link.url}
                target={link.external ? "_blank" : undefined}
                rel={link.external ? "noopener noreferrer" : undefined}
                className="text-muted-foreground hover:text-foreground"
              >
                {link.label}
              </a>
            ))}
          </nav>
          
          {/* Social links */}
          <div className="flex gap-4">
            {socialLinks?.map((social) => (
              <a 
                key={social.platform} 
                href={social.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-primary"
              >
                <SocialIcon platform={social.platform} />
              </a>
            ))}
          </div>
        </div>
        
        {/* Copyright */}
        <p className="mt-8 text-sm text-muted-foreground">
          {footerCopyright || `© ${new Date().getFullYear()} ${brand.name}. All rights reserved.`}
        </p>
      </div>
    </footer>
  );
}
```

### 4. Custom CSS Injection

```tsx
// app/root.tsx
export function Layout({ children }: { children: React.ReactNode }) {
  const data = useRouteLoaderData<typeof loader>("root");
  const customCss = data?.brandConfig?.content?.customCss;
  
  return (
    <html>
      <head>
        {/* Tenant custom CSS (sanitized) */}
        {customCss && (
          <style dangerouslySetInnerHTML={{ __html: sanitizeCss(customCss) }} />
        )}
      </head>
      {/* ... */}
    </html>
  );
}
```

### 5. Where the Content Comes From

> **Since the move to the Storefront REST API, the API serves no branding.** `GET /storefront` carries
> only payment wiring and locations; a storefront's look lives in `app/brand.config.ts` and
> `THEME_DEFAULTS` in `app/lib/brand/config.ts` (see `AGENTS.md` → Branding). Decide before starting
> whether these values stay local config (recommended, no backend work) or become new `GET /storefront`
> fields, which would need a backend change and a mapping in `toAccount` (`app/lib/rest/adapters.ts`).

As local config, the content would be a typed object next to the brand config, for example:

```typescript
// app/content.config.ts
export const content = {
  heroTitle: "…",
  heroSubtitle: "…",
  announcementMessage: null,
  footerLinks: [{ label: "Terms", url: "/terms", external: false }],
  socialLinks: [],
  termsUrl: null,
  privacyUrl: null,
};
```

## Files to Create

- `app/lib/brand/content.ts` - Content types
- `app/components/layout/announcement-bar.tsx` - Announcement component

## Files to Modify

- `app/lib/brand/config.ts` - Add content to BrandConfig
- `app/components/layout/footer.tsx` - Dynamic footer content
- `app/root.tsx` - Custom CSS injection

## Benefits

- Marketing flexibility per tenant
- Dynamic promotions via announcement bar
- Consistent legal link management
- Advanced customization for enterprise tenants

## Complexity

**Medium** - Requires content management in backend

## Status

**Proposed** - Requires backend content storage
