# Google Pay Express Checkout

## Overview

Enable Google Pay as an express checkout option to provide faster, one-tap payments for customers with saved cards in their Google accounts.

## Current State

- Stripe `ExpressCheckoutElement` is already implemented in `app/components/stripe/express-checkout.tsx`
- Apple Pay may already work if enabled in Stripe Dashboard
- Google Pay requires Stripe Dashboard configuration

## Implementation

### Stripe Dashboard Setup

1. Go to Stripe Dashboard > Settings > Payment Methods
2. Enable "Google Pay" under Wallets
3. Configure domain verification if required

### Code Changes (if needed)

The existing `ExpressCheckoutElement` from Stripe should automatically show Google Pay when:
- Enabled in Stripe Dashboard
- User has Google Pay configured in their browser/device
- Domain is verified with Google

### Files

- `app/components/stripe/express-checkout.tsx` - Express checkout component
- `app/components/stripe/stripe-provider.tsx` - Stripe provider configuration

## Benefits

- Faster checkout reduces cart abandonment
- One-tap payments on mobile devices
- Leverages saved cards from Google accounts
- No additional user account creation needed

## Testing

1. Enable Google Pay in Stripe test mode
2. Use Chrome with a Google account that has cards saved
3. Verify Google Pay button appears in express checkout section
4. Complete a test purchase

## Status

**Proposed** - Requires Stripe Dashboard configuration
