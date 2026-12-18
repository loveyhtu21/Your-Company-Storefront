# reCAPTCHA v3 Bot Protection

## Overview

Implement reCAPTCHA v3 to protect login, signup, and checkout forms from automated attacks without adding friction for legitimate users.

## Current State

- No bot protection on authentication forms
- Vulnerable to:
  - Credential stuffing attacks
  - Fake account creation
  - Automated checkout abuse

## Implementation

### Environment Variables

```
# Frontend (public)
VITE_GOOGLE_RECAPTCHA_SITE_KEY=6Lc...

# Backend (secret - Rails app)
GOOGLE_RECAPTCHA_SECRET_KEY=6Lc...
```

### Frontend Changes

**Files to Modify:**
- `app/root.tsx` - Load reCAPTCHA script
- `app/routes/login.tsx` - Execute reCAPTCHA on form submit
- `app/routes/signup.tsx` - Execute reCAPTCHA on form submit
- `app/routes/checkout.tsx` - Execute reCAPTCHA on payment submit

**New Utility:**
```typescript
// app/lib/recaptcha.ts
export async function executeRecaptcha(action: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!window.grecaptcha) {
      reject(new Error('reCAPTCHA not loaded'));
      return;
    }
    window.grecaptcha.ready(() => {
      window.grecaptcha
        .execute(import.meta.env.VITE_GOOGLE_RECAPTCHA_SITE_KEY, { action })
        .then(resolve)
        .catch(reject);
    });
  });
}
```

### Backend Changes (Rails)

- Add `recaptcha` gem or verify manually via API
- Verify token on protected endpoints:
  - `POST /auth/login`
  - `POST /auth/signup`
  - `POST /checkout/create_order`
- Block requests with score < 0.5 (configurable threshold)

### Flow

```
User submits form
  → Frontend executes reCAPTCHA with action name
  → Token returned (invisible to user)
  → Token sent with form data to backend
  → Backend verifies token with Google
  → Google returns score (0.0 = bot, 1.0 = human)
  → Backend allows/blocks based on score
```

## Benefits

- Invisible protection (no CAPTCHA puzzles)
- Blocks automated attacks
- Score-based decisions allow fine-tuning
- Action names help identify attack patterns
- Free tier covers most use cases

## Google Cloud Console Setup

1. Go to google.com/recaptcha/admin
2. Register site with reCAPTCHA v3
3. Add domains (localhost for dev, production domain)
4. Get Site Key (public) and Secret Key (private)

## Considerations

- reCAPTCHA v3 is invisible - no user interaction required
- Score threshold can be adjusted based on false positive rate
- Consider fallback for edge cases (manual review, email verification)
- Privacy policy should mention reCAPTCHA usage

## Status

**Proposed** - Requires Google reCAPTCHA registration and frontend/backend implementation
