# Cart Functionality Test Plan

> Last Updated: January 12, 2026  
> Author: AI Assistant

## Overview

Comprehensive manual test plan to verify all cart actions and flows work correctly for both guest and authenticated users, including cart merge on login and cart clear on logout.

## Recent Fix: Removed localStorage Persistence from Auth/Account Stores

On January 12, 2026, a comprehensive fix was implemented for session and cart bugs related to localStorage/hydration mismatches. The root cause was that auth and account stores were incorrectly using Zustand's `persist` middleware, creating a conflict between server session state (source of truth) and stale localStorage data.

**Root Cause:**
- `auth.ts` and `account.ts` were persisted to localStorage (`skutally-auth`, `skutally-account`)
- When user logged out, server cleared the session cookie but localStorage retained old data
- On page reload, stale localStorage data caused UI to show wrong auth state (e.g., account switcher visible when logged out, cart items persisting across account switches)

**Solution:**
- Removed `persist` middleware from `auth.ts` and `account.ts` (per original documentation intent)
- Auth/account state now comes only from server session via `AuthSync` and `AccountSync`
- Cart store (`cart.ts`) keeps `persist` for guest cart support
- Added explicit `clearCartLocalStorage()` on logout and account switch

**Files Changed:**
- `app/lib/stores/auth.ts` - Removed `persist` middleware, removed `_hasHydrated` logic
- `app/lib/stores/account.ts` - Removed `persist` middleware
- `app/lib/stores/cart.ts` - Added `clearCartLocalStorage()` helper
- `app/lib/hooks/useCartSync.ts` - Simplified hydration logic, clears cart localStorage on logout
- `app/components/auth-sync.tsx` - Added session tracking (`skutally-auth-session`) to detect logout across page reloads
- `app/components/features/account-switcher.tsx` - Clears cart before account switch reload
- `app/components/layout/header.tsx` - Uses root loader data for auth state (SSR-consistent)

## Prerequisites

- [ ] Backend server running (Rails API)
- [ ] Frontend server running (`pnpm dev`)
- [ ] Test account: an email you can receive verification codes for
- [ ] Access to Rails terminal for verification codes

## How to Find Verification Codes

The verification code is logged in the Rails terminal when a sign-in request is made. Look for output like:

```
[ActiveJob] Enqueued ActionMailer::MailDeliveryJob ... 
  "CustomerMailer", "sign_in_code_email", "deliver_now", 
  {:args=>[..., "282262"]}
```

The 6-digit code (e.g., `282262`) is the verification code. You can also use:

```bash
# Grep for the latest code in Rails terminal output
grep -o '"[0-9]\{6\}"' <rails_terminal_log> | tail -1
```

## Test Flows Diagram

```mermaid
flowchart TB
    subgraph setup [Setup: Seed Server Cart]
        S1[Login] --> S2[Clear cart]
        S2 --> S3[Add items to cart]
        S3 --> S4[Logout]
    end
    
    subgraph guestFlow [Guest Flow]
        G1[Add different items as guest] --> G2[Update quantities]
        G2 --> G3[Login]
        G3 --> G4[Verify cart merge]
    end
    
    subgraph authFlow [Authenticated Flow]
        A1[Add more items] --> A2[Update quantities]
        A2 --> A3[Remove item]
        A3 --> A4[Logout]
        A4 --> A5[Verify cart cleared]
    end
    
    setup --> guestFlow --> authFlow
```

---

## SETUP: Seed Server Cart for Merge Testing

Before testing guest-to-authenticated cart merge, we need to populate the server cart with items.

### Setup Steps

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Navigate to `/login` | Login page displays |
| 2 | Login with `your-test-account@example.com` | Authenticated, redirects to products |
| 3 | Navigate to `/cart` | Cart page displays |
| 4 | Click "Clear Cart" | Cart is empty |
| 5 | Navigate to `/products` | Products grid displays |
| 6 | Add **iMac 27"** to cart | Badge shows "1 Cart" |
| 7 | Add **iMac 27"** again | Badge shows "2 Cart" |
| 8 | Add **Mac Pro** to cart | Badge shows "3 Cart" |
| 9 | Navigate to `/cart` | Verify: iMac 27" (qty 2), Mac Pro (qty 1) |
| 10 | Navigate to `/api/logout` | Logged out, cart cleared locally |
| 11 | Verify cart badge | Shows just "Cart" (empty) |

**Server state after setup:** iMac 27" (qty 2), Mac Pro (qty 1) = 3 items

---

## Test Suite 1: Guest Cart Operations

### Test 1.1 - Add Multiple Different Items

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Navigate to `/products` | Products grid displays |
| 2 | Add **iMac 21.5"** to cart | Badge shows "1 Cart" |
| 3 | Add **Macbook Pro 13"** to cart | Badge shows "2 Cart" |
| 4 | Navigate to `/cart` | Both items visible with qty 1 each |

### Test 1.2 - Add Same Item Multiple Times (Quantity Stacking)

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Navigate to `/products` | Products grid displays |
| 2 | Add **iPad Pro 12.9" Space Gray** to cart | Badge shows "3 Cart" |
| 3 | Add **iPad Pro 12.9" Space Gray** again | Badge shows "4 Cart" |
| 4 | Navigate to `/cart` | iPad Pro 12.9" Space Gray shows qty 2 |

> **Important**: Use the same color variant (Space Gray) for both adds to test quantity stacking. Different variants are treated as different products.

### Test 1.3 - Update Quantity in Cart

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Navigate to `/cart` | Cart displays items |
| 2 | Click "+" on iMac 21.5" | Quantity: 1 → 2 |
| 3 | Click "-" on iPad Pro 12.9" Space Gray | Quantity: 2 → 1 |
| 4 | Verify subtotal | Updates correctly |
| 5 | Verify badge | Shows correct total count (4 items) |

### Test 1.4 - Cart Persistence (Page Refresh)

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Refresh the page (F5) | Cart items persist |
| 2 | Navigate to `/products` and back | Cart items persist |

**Guest cart state:** iMac 21.5" (qty 2), Macbook Pro 13" (qty 1), iPad Pro 12.9" Space Gray (qty 1) = 4 items

---

## Test Suite 2: Guest to Authenticated Cart Merge

### Test 2.1 - Login and Verify Merge

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Navigate to `/login` | Login page displays |
| 2 | Enter `your-test-account@example.com` | Email accepted |
| 3 | Click Continue | Verification code sent |
| 4 | Enter code from Rails terminal | Code accepted |
| 5 | Click Sign In | Authenticated, redirects to products |
| 6 | Check cart badge | Should show merged count |
| 7 | Navigate to `/cart` | Verify merged items |

**Expected merged cart:**

| Item | Source | Expected Qty |
|------|--------|--------------|
| iMac 27" | Server | 2 |
| Mac Pro | Server | 1 |
| iMac 21.5" | Guest | 2 |
| Macbook Pro 13" | Guest | 1 |
| iPad Pro 12.9" Space Gray | Guest | 1 |
| **Total** | | **7 items** |

> **Note**: Actual counts may vary if the server cart has items from previous sessions. The key is that guest items should be merged with server items.

---

## Test Suite 3: Authenticated Cart Operations

### Test 3.1 - Add Item (Server Sync)

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Navigate to `/products` | Products grid displays |
| 2 | Add **iMac Pro** to cart | Badge updates (+1) |
| 3 | Check network tab | POST to `/api/cart` with `intent: add` |

> **Note**: If iMac Pro is unavailable, use any available product not already in cart.

### Test 3.2 - Update Quantity (Debounced Sync)

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Navigate to `/cart` | Items visible |
| 2 | Rapidly click "+" 3 times on Mac Pro | Quantity: 1 → 4 |
| 3 | Check network tab | Only 1 POST after 300ms debounce |
| 4 | Refresh page | Quantity persists at 4 |

### Test 3.3 - Remove Item (Server Sync)

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Click "X" button on any cart item | Item removed from cart |
| 2 | Verify badge | Count decreases by item quantity |
| 3 | Toast shows | "Removed from cart" with Undo button |
| 4 | Check network tab | POST to `/api/cart` with `intent: remove` |
| 5 | Refresh page | Item stays removed |

> **UI Note**: The remove button (X) is located in the top-right corner of each cart item card.

### Test 3.4 - Undo Remove

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Remove Macbook Pro 13" | Toast with "Undo" appears |
| 2 | Click "Undo" within 5 seconds | Item restored to cart |
| 3 | Badge updates | Count restored |

---

## Test Suite 4: Logout Cart Clear

### Test 4.1 - Logout Clears Local Cart

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Note current cart contents | Items in cart |
| 2 | Navigate to `/api/logout` | Redirects to home |
| 3 | Check cart badge | Shows just "Cart" (empty) |
| 4 | Navigate to `/cart` | "Your cart is empty" |

### Test 4.2 - Re-Login Restores Server Cart

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Login again with `your-test-account@example.com` | Authenticated |
| 2 | Check cart | Server cart restored (all items from session) |

---

## Test Suite 5: Account Switching (B2B)

### Test 5.1 - Account Switcher Hidden When Logged Out

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Navigate to `/api/logout` | Logged out |
| 2 | Check header | Account switcher dropdown NOT visible |
| 3 | Open mobile menu | Account switcher NOT visible |

### Test 5.2 - Cart Clears on Account Switch

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Login with an account that has company contacts | Account switcher visible |
| 2 | Add items to cart | Cart badge shows item count |
| 3 | Use account switcher to switch to a company account | Page reloads |
| 4 | Check cart badge | Shows "Cart" (empty) or different cart |
| 5 | Check localStorage | `skutally-cart` should be empty/reset |

> **Note**: This test requires a B2B user account with `companyContacts`. The account switcher only appears for users with company contacts.

---

## Test Suite 6: Edge Cases

### Test 6.1 - Stock Limit Validation

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Navigate to `/products` | Products grid displays |
| 2 | Find **Surface Go** (shows "Out of Stock") | Button should be disabled |
| 3 | Verify you cannot add it to cart | No cart update occurs |

> **Note**: For testing "Not enough stock" when increasing quantity, you need a product with limited inventory. Check with the backend team for test products with stock limits.

### Test 6.2 - Clear Cart as Authenticated

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Navigate to `/cart` with items | Items visible |
| 2 | Click "Clear Cart" | All items removed |
| 3 | Check network tab | POST to `/api/cart` with `intent: clear` |
| 4 | Refresh page | Cart stays empty |
| 5 | Verify badge | Shows just "Cart" (no count) |

---

## Test Suite 7: Quick Logout Sync Verification

This is a focused test to verify the cart logout sync fix is working correctly.

### Test 7.1 - Guest Add, Login Merge, Logout Clear, Re-Login Restore

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Start as guest (logged out) | Cart badge shows "Cart" (empty) |
| 2 | Navigate to `/products` | Products grid displays |
| 3 | Add **iMac 21.5"** to cart | Badge shows "1 Cart" |
| 4 | Add **Macbook Pro 13"** to cart | Badge shows "2 Cart" |
| 5 | Navigate to `/login` | Login page displays |
| 6 | Enter `your-test-account@example.com`, continue | Verification page displays |
| 7 | Enter code from Rails terminal | Code accepted |
| 8 | Click Sign In | Authenticated, redirects to products |
| 9 | Check cart badge | Shows merged count (guest + server items) |
| 10 | Navigate to `/api/logout` | Redirects to home page |
| 11 | **Check cart badge immediately** | Shows just "Cart" (empty) - **CRITICAL** |
| 12 | Navigate to `/login` again | Login page displays |
| 13 | Enter email, get new code, sign in | Authenticated |
| 14 | Check cart badge | Shows server cart count (items restored) |

> **Critical Test Point**: Step 11 is the key verification that the fix works. Before the fix, the cart would still show items after logout due to stale localStorage data in auth/account stores.

### Console Logging

When running this test, check the browser console for these log messages:

```
[AuthSync] Cleared stale localStorage key: skutally-auth
[AuthSync] Cleared stale localStorage key: skutally-account
[AuthSync] Initial sync { serverUser: "...", storeUser: null }
[CartSync] Initial state: { isAuthenticated: true/false }
[CartSync] Logout detected, clearing cart
[Cart] Cleared localStorage
```

These logs confirm the localStorage cleanup and logout detection is working.

---

## Quick Smoke Test Checklist

- [ ] **Setup:** Login, clear cart, add items, logout
- [ ] Guest: Add different items
- [ ] Guest: Update quantities
- [ ] Guest: Cart persists on refresh
- [ ] Guest -> Login: Cart merges with server cart
- [ ] Auth: Add item syncs to server
- [ ] Auth: Update quantity (debounced) syncs
- [ ] Auth: Remove item syncs
- [ ] Auth: Undo remove works
- [ ] Auth -> Logout: Cart clears completely
- [ ] Re-login: Server cart restored
- [ ] **B2B**: Account switcher hidden when logged out
- [ ] **B2B**: Cart clears on account switch
- [ ] Quick logout sync test (Test Suite 7)

---

## Notes

- Use `your-test-account@example.com` for authentication
- Check Rails terminal for verification codes
- Use browser DevTools Network tab to verify API calls
- Use browser DevTools Application > Local Storage to inspect `skutally-cart` state
- Only `skutally-cart` should exist in localStorage (auth/account are NOT persisted)

---

## Available Test Products

Based on the current product catalog, these products are available for testing:

| Product | SKU | Price | Notes |
|---------|-----|-------|-------|
| iMac 21.5" | 4881013 | $100.00 | Good for guest cart tests |
| iMac 27" | 4881400 | $1,699.99 | Good for setup/server cart |
| Macbook Pro 13" | 5998400 | $1,799.99 | Good for guest cart tests |
| Macbook Pro 15" | 5998600 | $2,099.99 | Alternative option |
| iMac Pro | 5999003 | varies | Good for auth add test |
| Surface Pro | 6251988 | varies | Alternative option |
| Surface Go | 6261393 | varies | **Out of Stock** - for edge case testing |
| Mac Pro | 6262106 | $3,199.99 | Good for setup/server cart |
| iPad Pro 12.9" Space Gray | 9078031 | $949.99 | Good for quantity stacking |
| iPad Pro 12.9" Silver | 9079012 | varies | Alternative option |
| iPad Pro 12.9" Gold | 9079067 | varies | Alternative option |

---

## Test Execution Log Template

Use this template to log test execution results:

```markdown
### Test Run: [DATE]

**Tester**: [Name]
**Environment**: [local/staging/prod]
**Browser**: [Chrome/Firefox/Safari]

| Suite | Test | Status | Notes |
|-------|------|--------|-------|
| 1 | 1.1 Add Multiple Items | ✅/❌ | |
| 1 | 1.2 Quantity Stacking | ✅/❌ | |
| 1 | 1.3 Update Quantity | ✅/❌ | |
| 1 | 1.4 Cart Persistence | ✅/❌ | |
| 2 | 2.1 Login Merge | ✅/❌ | |
| 3 | 3.1 Add (Server Sync) | ✅/❌ | |
| 3 | 3.2 Update (Debounced) | ✅/❌ | |
| 3 | 3.3 Remove Item | ✅/❌ | |
| 3 | 3.4 Undo Remove | ✅/❌ | |
| 4 | 4.1 Logout Clears | ✅/❌ | |
| 4 | 4.2 Re-login Restores | ✅/❌ | |
| 5 | 5.1 Switcher Hidden Logged Out | ✅/❌ | |
| 5 | 5.2 Cart Clears on Switch | ✅/❌/⏭️ | B2B account required |
| 6 | 6.1 Stock Limit | ✅/❌/⏭️ | |
| 6 | 6.2 Clear Cart | ✅/❌ | |

**Issues Found**:
- 

**Overall**: PASS/FAIL
```

---

## Known Behaviors & Observations

Based on test execution on January 10-12, 2026:

1. **Cart merge accumulates over sessions**: When re-logging in, the server cart may contain items from previous sessions, not just the seeded items from setup.

2. **Form submission quirks**: The verification code form sometimes requires clicking the "Sign In" button rather than pressing Enter.

3. **Re-send code**: Clicking "Resend" generates a new code and invalidates the old one - make sure to get the latest code from logs.

4. **Cart badge format**: Shows "N Cart" when items exist, just "Cart" when empty.

5. **Remove button location**: The X button for removing items is in the top-right corner of each cart item card.

6. **Auth/Account stores no longer persisted (Fixed Jan 12, 2026)**: The auth and account stores no longer use Zustand's `persist` middleware. Auth state comes from server session only, synced via `AuthSync`. This eliminates the source of hydration mismatches - there's no stale localStorage data to conflict with server state. Only the cart store is persisted (for guest cart support), and it's explicitly cleared on logout/account switch.
