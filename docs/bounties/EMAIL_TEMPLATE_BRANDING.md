# Email Template Branding

## Overview

Ensure transactional emails (order confirmation, shipping updates, password reset) match the tenant's storefront branding.

## Current State

- Email templates are handled by the backend
- No frontend involvement in email branding
- Emails may not match storefront colors/logos

## Proposed Implementation

### 1. Email Branding Configuration

The backend email service should receive branding data from the account settings:

```typescript
// Types for documentation - backend implementation
interface EmailBranding {
  // Logo
  logoUrl: string;              // Email-safe logo (recommend: 200x50px max)
  logoAlt: string;              // Alt text for logo
  
  // Colors (use hex for email compatibility)
  primaryColor: string;         // #RRGGBB format
  secondaryColor: string;
  backgroundColor: string;      // Email background
  textColor: string;            // Primary text color
  
  // Footer
  companyName: string;
  companyAddress: string;       // Required for CAN-SPAM
  supportEmail: string;
  unsubscribeUrl: string;
  
  // Links
  websiteUrl: string;
  privacyPolicyUrl: string;
  termsUrl: string;
  
  // Social
  socialLinks: Array<{
    platform: string;
    url: string;
    iconUrl: string;
  }>;
}
```

### 2. Frontend: Export Branding for Backend

Create an API endpoint that the backend can call to get current branding:

```typescript
// app/routes/api.brand.tsx
import type { Route } from "./+types/api.brand";
import { createBrandConfig } from "~/lib/brand/config";

// Branding is local to this storefront (app/brand.config.ts): the REST API
// serves none, so this endpoint reads the brand config, not the API.
export async function loader({ request }: Route.LoaderArgs) {
  const brand = createBrandConfig();

  // Convert OKLCH to hex for email compatibility
  const emailBranding = {
    logoUrl: brand.logoUrl,
    primaryColor: oklchToHex(brand.primaryColor),
    secondaryColor: oklchToHex(brand.secondaryColor),
    companyName: brand.name,
    // ... other fields
  };

  return Response.json(emailBranding, {
    headers: {
      "Cache-Control": "public, max-age=300",
    },
  });
}
```

### 3. Color Conversion Utility

```typescript
// app/lib/brand/color-utils.ts
export function oklchToHex(oklch: string | null): string {
  if (!oklch) return "#000000";
  
  // Parse OKLCH: oklch(0.72 0.17 160)
  const match = oklch.match(/oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)\)/);
  if (!match) return "#000000";
  
  const [, l, c, h] = match.map(Number);
  
  // Convert OKLCH to sRGB hex
  // (simplified - use a proper color library for production)
  // Consider using culori or color.js for accurate conversion
  
  return "#" + rgbToHex(oklchToRgb(l, c, h));
}
```

### 4. Email Template Guidelines

Document requirements for backend team:

```markdown
## Email Template Requirements

### Logo
- Use `brandingLogoUrl` from account
- Max width: 200px, max height: 50px
- Always include alt text with store name
- Fallback: Text-only store name

### Colors
- Primary color for buttons and links
- Keep text dark on light backgrounds for readability
- Test in dark mode email clients

### Fonts
- Use web-safe fonts only (Arial, Georgia, etc.)
- Custom fonts won't work in email

### Structure
```html
<table>
  <!-- Header with logo -->
  <tr>
    <td style="background-color: {primaryColor}; padding: 20px;">
      <img src="{logoUrl}" alt="{storeName}" />
    </td>
  </tr>
  
  <!-- Content -->
  <tr>
    <td style="padding: 40px;">
      {content}
    </td>
  </tr>
  
  <!-- Footer -->
  <tr>
    <td style="background-color: #f5f5f5; padding: 20px; font-size: 12px;">
      {companyName}<br/>
      {companyAddress}<br/>
      <a href="{unsubscribeUrl}">Unsubscribe</a>
    </td>
  </tr>
</table>
```

### Required Emails
1. Order confirmation
2. Shipping notification
3. Delivery confirmation
4. Password reset (if using passwords)
5. Verification code
6. Invoice/receipt
```

### 5. Preview Component (Optional)

For admin preview of email templates:

```tsx
// app/routes/admin.email-preview.tsx
export default function EmailPreview() {
  const brand = useBrand();
  
  return (
    <div className="max-w-[600px] mx-auto bg-white">
      <div 
        className="p-5 text-center"
        style={{ backgroundColor: brand.primaryColor }}
      >
        {brand.logoUrl ? (
          <img src={brand.logoUrl} alt={brand.name} className="h-12 mx-auto" />
        ) : (
          <span className="text-2xl font-bold text-white">{brand.name}</span>
        )}
      </div>
      
      <div className="p-10">
        <h1 className="text-2xl font-bold mb-4">Order Confirmed!</h1>
        <p>Thank you for your order. We'll send tracking info soon.</p>
        
        <a 
          href="#"
          className="inline-block mt-6 px-6 py-3 rounded text-white"
          style={{ backgroundColor: brand.primaryColor }}
        >
          View Order
        </a>
      </div>
      
      <div className="p-5 bg-gray-100 text-sm text-gray-600 text-center">
        <p>{brand.name}</p>
        <p>123 Store Street, City, State 12345</p>
        <a href="#" className="text-gray-600 underline">Unsubscribe</a>
      </div>
    </div>
  );
}
```

## Files to Create

- `app/routes/api.brand.tsx` - Branding API for backend
- `app/lib/brand/color-utils.ts` - Color conversion utilities

## Backend Requirements

- Email service must fetch branding from API
- Templates must use branding variables
- Consider using email service like SendGrid, Postmark, or Resend
- Implement template preview in admin panel

## Benefits

- Consistent brand experience
- Professional transactional emails
- Easy updates without code changes
- Improved customer trust

## Complexity

**Medium** - Requires backend email service integration

## Status

**Proposed** - Requires backend coordination
