# Account Switching Test Plan

> Last Updated: January 12, 2026  
> Author: AI Assistant

## Overview

Comprehensive manual test plan to verify B2B account switching functionality, including switching between personal and company accounts, cart behavior on switch, and session persistence.

## Recent Implementation: January 12, 2026

Account switching was implemented to properly track the original authenticated user separately from the active customer context. Key changes:

**Files Changed:**
- `app/lib/session.server.ts` - Added `originalUserId` and `activeContactId` to session
- `app/lib/stores/account.ts` - Refactored to track `originalUser`, `activeCustomer`, `activeContactId`
- `app/routes/api.account.switch.tsx` - Preserves original user context across switches
- `app/root.tsx` - Determines original user from `me.contact.customer`
- `app/components/features/account-switcher.tsx` - Uses original user's contacts for switcher
- `app/lib/rest/adapters.ts` - `toMe` maps `GET /me`, including `contact.customer.companyContacts`

## Prerequisites

- [ ] Backend server running (Rails API)
- [ ] Frontend server running (`pnpm dev`)
- [ ] Test account with company contacts (B2B user)
- [ ] At least 2 company contacts configured for the test user
- [ ] Access to Rails terminal for verification codes

## Test Account Requirements

You need a test account that:
1. Is a customer in the system (can log in)
2. Has `companyContacts` - meaning they are listed as a contact on other company accounts
3. Has at least 2 company contacts for full testing

Check with backend team or Rails console:
```ruby
# Find customers with company contacts
Customer.joins(:company_contacts).distinct.pluck(:email)
```

## Architecture Reference

```mermaid
flowchart TD
    subgraph login [Initial Login]
        A[User logs in] --> B["Session: originalUserId=user-123, activeContactId=null"]
        B --> C["me.customer = User-123"]
        C --> D["me.contact = null"]
    end
    
    subgraph switchCompany [Switch to Company]
        E["selectContact(contact-A)"] --> F["Session: originalUserId=user-123, activeContactId=contact-A"]
        F --> G["me.customer = Company-A"]
        G --> H["me.contact = Contact-A"]
        H --> I["me.contact.customer = User-123"]
    end
    
    subgraph switchBack [Switch Back to Personal]
        J["selectContact(user-123-id)"] --> K["Session: originalUserId=user-123, activeContactId=null"]
        K --> L["me.customer = User-123"]
        L --> M["me.contact = null"]
    end
    
    login --> switchCompany --> switchBack
```

---

## Test Suite 1: Account Switcher Visibility

### Test 1.1 - Switcher Appears for Users with Company Contacts

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Login with B2B test account | Authenticated successfully |
| 2 | Navigate to any page with header | Account switcher dropdown visible |
| 3 | Verify switcher content | Shows personal account + all company contacts |

### Test 1.2 - Switcher Hidden for Users Without Company Contacts

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Login with regular account (no company contacts) | Authenticated successfully |
| 2 | Navigate to any page with header | Account switcher NOT visible |

### Test 1.3 - Switcher Shows Correct Accounts

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Login with B2B test account | Authenticated |
| 2 | Click account switcher dropdown | Dropdown opens |
| 3 | Verify personal account listed | Shows user's name/business with User icon |
| 4 | Verify company accounts listed | Each company shows business name with Buildings icon |
| 5 | Verify current selection | Personal account has checkmark (initial state) |

---

## Test Suite 2: Switch to Company Account

### Test 2.1 - Switch from Personal to Company

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Login with B2B test account | On personal account |
| 2 | Open account switcher | Current: personal account |
| 3 | Select a company account | Loading state shown |
| 4 | Wait for page reload | Page reloads automatically |
| 5 | Verify account switcher | Shows company account as current |
| 6 | Verify toast message | "Switched to [Company Name]" |

### Test 2.2 - Verify Session Updates Correctly

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | After switching to company account | On company account |
| 2 | Open DevTools > Application > Cookies | Find `skutally_session` cookie |
| 3 | Decode session (or check network) | `originalUserId` unchanged, `activeContactId` set |

> **Note**: Session is encrypted, so you may need to verify via API response or console logs.

### Test 2.3 - Verify Cart Clears on Switch

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Login with B2B test account | On personal account |
| 2 | Navigate to `/products` | Products displayed |
| 3 | Add item to cart | Badge shows "1 Cart" |
| 4 | Switch to company account | Page reloads |
| 5 | Check cart badge | Shows "Cart" (empty) |
| 6 | Navigate to `/cart` | "Your cart is empty" |

### Test 2.4 - Verify UI Reflects New Context

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Switch to company account | On company account |
| 2 | Check header/profile | Shows company name/context |
| 3 | Navigate to `/cart` | Cart is for company context |
| 4 | Add item to cart | Item added to company's cart |

---

## Test Suite 3: Switch Between Company Accounts

### Test 3.1 - Switch from Company A to Company B

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Ensure on Company A account | Switcher shows Company A current |
| 2 | Add items to cart as Company A | Badge shows items |
| 3 | Open account switcher | Company A has checkmark |
| 4 | Select Company B | Loading, then page reload |
| 5 | Verify switcher shows Company B | Company B now has checkmark |
| 6 | Verify cart cleared | Shows "Cart" (empty) |
| 7 | Verify original user's contacts still shown | Switcher still shows same list of accounts |

### Test 3.2 - Verify Original User Context Preserved

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | While on Company B | On company account |
| 2 | Check account switcher options | Still shows: Personal + Company A + Company B |
| 3 | Verify all options are selectable | Can switch to any account |

> **Critical**: The account switcher should always show the original user's company contacts, NOT the active company's contacts.

---

## Test Suite 4: Switch Back to Personal Account

### Test 4.1 - Switch from Company to Personal

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Ensure on a company account | Switcher shows company current |
| 2 | Open account switcher | Personal account listed with User icon |
| 3 | Select personal account | Loading, then page reload |
| 4 | Verify switcher shows personal | Personal account has checkmark |
| 5 | Verify toast message | "Switched to personal account" |

### Test 4.2 - Verify Full Context Restoration

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | After switching to personal | On personal account |
| 2 | Add items to cart | Items added to personal cart |
| 3 | Navigate to orders | Shows personal orders |
| 4 | Check profile/header | Shows personal name/business |

---

## Test Suite 5: Persistence After Page Reload

### Test 5.1 - Company Account Persists After Refresh

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Switch to company account | On company account |
| 2 | Refresh page (F5) | Page reloads |
| 3 | Check account switcher | Still shows company as current |
| 4 | Verify context | Still operating as company |

### Test 5.2 - Personal Account Persists After Refresh

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Switch to personal account | On personal account |
| 2 | Refresh page (F5) | Page reloads |
| 3 | Check account switcher | Still shows personal as current |

### Test 5.3 - Context Persists Across Navigation

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Switch to company account | On company account |
| 2 | Navigate to `/products` | Products page loads |
| 3 | Navigate to `/cart` | Cart page loads |
| 4 | Navigate to `/orders` | Orders page loads |
| 5 | Check account switcher on each page | Consistently shows company as current |

---

## Test Suite 6: Cart Behavior

### Test 6.1 - Cart Isolation Between Accounts

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Login, on personal account | Empty cart |
| 2 | Add "Product A" to cart | Badge shows "1 Cart" |
| 3 | Switch to Company account | Cart clears |
| 4 | Add "Product B" to cart | Badge shows "1 Cart" |
| 5 | Switch back to personal | Cart clears |
| 6 | Add item, check | Personal cart starts fresh |

> **Note**: Each account context has its own cart on the server. Switching clears the local cart and the server returns the cart for the new context.

### Test 6.2 - Server Cart Restoration

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | On personal account, add items | Items in cart |
| 2 | Switch to company account | Cart clears |
| 3 | Switch back to personal account | Personal cart restored from server |

> **Note**: This tests that the server maintains separate carts per customer+contact combination.

---

## Test Suite 7: Edge Cases

### Test 7.1 - User Without Company Contacts

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Login with regular (non-B2B) account | Authenticated |
| 2 | Check header | No account switcher visible |
| 3 | Verify normal functionality | Cart, checkout work normally |

### Test 7.2 - Network Error During Switch

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Open DevTools > Network | Network tab open |
| 2 | Enable "Offline" mode | Network disabled |
| 3 | Try to switch accounts | Error toast shown |
| 4 | Verify still on original account | Context unchanged |
| 5 | Disable offline mode | Network restored |
| 6 | Try switch again | Switch succeeds |

### Test 7.3 - Rapid Account Switching

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Quickly switch between accounts | Multiple rapid clicks |
| 2 | Wait for page to stabilize | Should end on last selected account |
| 3 | Verify no errors | No console errors, correct context |

### Test 7.4 - Logout While on Company Account

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Switch to company account | On company account |
| 2 | Navigate to `/api/logout` | Logged out |
| 3 | Login again | On personal account (fresh session) |
| 4 | Verify account switcher | Shows personal as current |

---

## Quick Smoke Test Checklist

- [ ] Login with B2B account - switcher visible
- [ ] Switch personal → company - works, cart clears
- [ ] Switch company A → company B - works, cart clears
- [ ] Switch company → personal - works
- [ ] Refresh page - context persists
- [ ] Account switcher always shows same list of accounts
- [ ] Logout from company account - clean logout

---

## Console Logging

When testing, check browser console for these log messages:

```
[AuthSync] Account switch detected
[AuthSync] Account switch detected on initial load
```

These confirm the auth sync is handling account switches correctly.

---

## API Verification

### Check Network Tab for Account Switch

| Request | Method | Payload | Response |
|---------|--------|---------|----------|
| `/api/account/switch` | POST | `{ contactId: "..." }` | `{ success: true, activeContactId: "..." }` |

The response should include:
- `success: true`
- `activeContactId` - the contact ID or null for personal
- `Set-Cookie` header updating the session

---

## Known Behaviors

1. **Cart always clears on switch**: This is intentional. Each customer has different pricing, credit terms, and inventory access.

2. **Account list never changes**: The switcher always shows the original user's company contacts, regardless of which account is active.

3. **Page reload on switch**: The page reloads to ensure all components pick up the new context from the server.

4. **Company icon vs User icon**: Personal account shows User icon, company accounts show Buildings icon.

---

## Related Documentation

- [Architecture Documentation](../ai-context/architecture.md)
- [Cart Functionality Test Plan](./cart-functionality.md)
- [Account Store Implementation](../../app/lib/stores/account.ts)

---

## Test Execution Log Template

```markdown
### Test Run: [DATE]

**Tester**: [Name]
**Environment**: [local/staging/prod]
**Browser**: [Chrome/Firefox/Safari]
**Test Account**: [email]

| Suite | Test | Status | Notes |
|-------|------|--------|-------|
| 1 | 1.1 Switcher Appears | ✅/❌ | |
| 1 | 1.2 Switcher Hidden | ✅/❌ | |
| 1 | 1.3 Correct Accounts | ✅/❌ | |
| 2 | 2.1 Personal → Company | ✅/❌ | |
| 2 | 2.2 Session Updates | ✅/❌ | |
| 2 | 2.3 Cart Clears | ✅/❌ | |
| 2 | 2.4 UI Reflects Context | ✅/❌ | |
| 3 | 3.1 Company A → B | ✅/❌ | |
| 3 | 3.2 Original User Preserved | ✅/❌ | |
| 4 | 4.1 Company → Personal | ✅/❌ | |
| 4 | 4.2 Full Context Restored | ✅/❌ | |
| 5 | 5.1 Persist After Refresh | ✅/❌ | |
| 5 | 5.2 Personal Persists | ✅/❌ | |
| 5 | 5.3 Persist Across Nav | ✅/❌ | |
| 6 | 6.1 Cart Isolation | ✅/❌ | |
| 6 | 6.2 Server Cart Restore | ✅/❌ | |
| 7 | 7.1 No Company Contacts | ✅/❌ | |
| 7 | 7.2 Network Error | ✅/❌ | |
| 7 | 7.3 Rapid Switching | ✅/❌ | |
| 7 | 7.4 Logout from Company | ✅/❌ | |

**Issues Found**:
- 

**Overall**: PASS/FAIL
```
