# B2B Credit Terms - Purchase Order Number Support

## Overview

Add Purchase Order (PO) number input capability to the B2B credit terms checkout flow. This allows B2B customers to attach their internal purchase order reference numbers to orders for accounting and tracking purposes.

## Current State

- Credit terms payment is already implemented in checkout
- Validation logic exists for credit eligibility (availableCredit, onHold status)
- UI shows payment method selection between credit card and credit terms
- `POST /orders` (`placeOrder` in `app/lib/rest/api.server.ts`) supports `pay_with_terms`
- **Missing**: PO number input field and backend integration

## Business Value

- B2B customers can track orders against their internal purchasing systems
- Improves accounting reconciliation for business customers
- Reduces support queries about order matching
- Professional feature expected by enterprise customers
- Facilitates multi-user account management and approval workflows

## User Flow

1. Customer adds items to cart and proceeds to checkout
2. Selects "Credit Terms" as payment method
3. Enters optional PO number (e.g., "PO-2024-001") in dedicated field
4. Places order with credit terms
5. PO number appears in order confirmation and order detail pages
6. Customer can reference PO number for internal tracking

## Requirements

### Functional
- Optional PO number input field (max 50 characters)
- Validation: alphanumeric with dashes, spaces, underscores only
- Field visible only when credit terms payment selected
- PO number stored with order in backend
- PO number displayed in order confirmation toast
- PO number prominently shown in order detail page
- PO number optionally shown in orders list

### Technical
- Client-side validation before submission
- Server-side validation in API route
- A `purchase_order_number` parameter on `POST /orders`
- TypeScript type updates for Order interface
- Accessible form with proper ARIA attributes
- Mobile-friendly input field

---

## Implementation Guide for AI Agents

### Phase 1: Add PO Number Input Field to Checkout UI

**File:** `app/routes/checkout.tsx`

**Add State Variables** (after line 340):
```typescript
const [purchaseOrderNumber, setPurchaseOrderNumber] = useState<string>("");
const [poNumberError, setPoNumberError] = useState<string>("");
```

**Add Validation Function** (after line 380):
```typescript
const validatePONumber = (value: string): string | undefined => {
  if (!value.trim()) return undefined; // Optional field
  if (value.length > 50) return "PO number must be 50 characters or less";
  if (!/^[a-zA-Z0-9\s\-_]+$/.test(value)) {
    return "PO number can only contain letters, numbers, spaces, dashes, and underscores";
  }
  return undefined;
};
```

**Add PO Input Field in Credit Terms Section** (insert after line 1605):
```typescript
{/* PO Number Input - Only visible when credit terms selected */}
{paymentMethod === "credit_terms" && (
  <div className="mt-4">
    <Label htmlFor="purchaseOrderNumber">
      Purchase Order Number (Optional)
    </Label>
    <Input
      id="purchaseOrderNumber"
      value={purchaseOrderNumber}
      onChange={(e) => {
        setPurchaseOrderNumber(e.target.value);
        if (poNumberError) {
          setPoNumberError(validatePONumber(e.target.value) || "");
        }
      }}
      onBlur={() => {
        const error = validatePONumber(purchaseOrderNumber);
        setPoNumberError(error || "");
      }}
      placeholder="PO-2024-001"
      maxLength={50}
      className={cn(poNumberError && "border-destructive")}
      aria-invalid={!!poNumberError}
    />
    {poNumberError && (
      <p className="mt-1.5 text-xs text-destructive">{poNumberError}</p>
    )}
    <p className="mt-1.5 text-xs text-muted-foreground">
      Add a reference number for your records
    </p>
  </div>
)}
```

**Update Submit Handler** (`handlePlaceOrderWithTerms`, lines 601-636):
```typescript
const handlePlaceOrderWithTerms = async () => {
  // Validate PO number before submission
  if (purchaseOrderNumber) {
    const error = validatePONumber(purchaseOrderNumber);
    if (error) {
      setPoNumberError(error);
      toast.error("Please fix the PO number error");
      return;
    }
  }

  setIsSubmitting(true);
  try {
    await updateCartOnServer();

    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        intent: "placeOrder",
        payWithTerms: true,
        purchaseOrderNumber: purchaseOrderNumber.trim() || null,
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Failed to place order");
    }

    const data = await response.json();
    clearCart();

    // Include PO number in success toast if provided
    const orderRef = data.salesOrder?.formattedNumber || data.salesOrder?.number;
    const poRef = purchaseOrderNumber ? ` (PO: ${purchaseOrderNumber})` : '';

    toast.success("Order placed successfully!", {
      description: `Order ${orderRef}${poRef} has been created`,
    });

    navigate("/orders");
  } catch (error: any) {
    console.error("Failed to place order:", error);
    toast.error(error.message || "Failed to place order");
  } finally {
    setIsSubmitting(false);
  }
};
```

---

### Phase 2: Send and Read the PO Number

**File:** `app/lib/rest/api.server.ts` (`placeOrder`)

Pass the PO number through to `POST /orders`:

```typescript
const body: Params = {
  sales_order_id: p.salesOrderId ?? null,
  pay_with_terms: p.payWithTerms ?? null,
  purchase_order_number: p.purchaseOrderNumber ?? null, // new
  // ... rest of fields
};
```

The caller (`app/routes/api.checkout.tsx`) sends `purchaseOrderNumber` with the other
`placeOrder` parameters.

---

### Phase 3: Update API Route Handler

**File:** `app/routes/api.checkout.tsx` (lines 87-103)

```typescript
case "placeOrder": {
  // Validate PO number if provided
  if (data.purchaseOrderNumber) {
    const poNumber = data.purchaseOrderNumber.trim();
    if (poNumber.length > 50) {
      return Response.json(
        { error: "PO number must be 50 characters or less" },
        { status: 400 }
      );
    }
    if (!/^[a-zA-Z0-9\s\-_]+$/.test(poNumber)) {
      return Response.json(
        { error: "PO number contains invalid characters" },
        { status: 400 }
      );
    }
  }

  const { data: result, errors } = await client.mutate({
    mutation: CREATE_ORDER_AND_PAY,
    variables: {
      payWithTerms: data.payWithTerms ?? true,
      purchaseOrderNumber: data.purchaseOrderNumber?.trim() || null,
    },
  });

  if (errors?.length) {
    return Response.json({ error: errors[0].message }, { status: 400 });
  }

  return Response.json({
    salesOrder: result?.createOrderAndPay?.salesOrder,
    cart: result?.createOrderAndPay?.cart,
  });
}
```

---

### Phase 4: Update TypeScript Types

**File:** `app/lib/types/index.ts` (around line 203)

Add to Order interface:
```typescript
export interface Order {
  id: string;
  number?: string;
  formattedNumber?: string;
  purchaseOrderNumber?: string | null;  // Add this field
  isDraft?: boolean;
  // ... rest of interface
}
```

---

### Phase 5: Display PO Number in Order Views

**File:** `app/lib/rest/adapters.ts` (`toOrder`)

Map the new field so the order list and order pages (`getMyOrders`, `getMyOrder`, `getSalesOrder`)
all carry it:

```typescript
export function toOrder(o: Json) {
  return {
    // ... existing fields
    purchaseOrderNumber: o.purchase_order_number ?? null, // new
  };
}
```

**File:** `app/routes/orders.tsx` (optional enhancement, line ~155)

Display PO number in orders list:
```typescript
{order.purchaseOrderNumber && (
  <p className="text-xs text-muted-foreground mt-1 font-mono">
    PO: {order.purchaseOrderNumber}
  </p>
)}
```

**File:** `app/routes/orders.$id.tsx` (create new file if doesn't exist)

Add prominent PO number display in order detail page after order header:
```typescript
{/* PO Number Card - Show prominently if present */}
{order.purchaseOrderNumber && (
  <Card className="border-primary/20 bg-primary/5">
    <CardContent className="flex items-center gap-3 py-4">
      <Receipt className="h-5 w-5 text-primary" />
      <div>
        <p className="text-sm text-muted-foreground">
          Purchase Order Number
        </p>
        <p className="font-mono font-medium">
          {order.purchaseOrderNumber}
        </p>
      </div>
    </CardContent>
  </Card>
)}
```

---

## Testing Checklist

### PO Number Input Validation
- [ ] Empty PO number submits successfully (optional field)
- [ ] Valid PO number (e.g., "PO-2024-001") accepts
- [ ] Invalid characters (e.g., "PO#123!") show error
- [ ] PO over 50 characters shows error
- [ ] Error clears when valid input entered
- [ ] Whitespace trimmed before submission

### Checkout Flow - Credit Terms
- [ ] PO field only appears when credit terms selected
- [ ] PO field hidden when credit card selected
- [ ] Can place order with PO number
- [ ] Can place order without PO number
- [ ] Order success toast shows PO if provided

### Credit Card Regression Testing
- [ ] PO field not visible for credit card payments
- [ ] Credit card payment flow still works
- [ ] No PO sent in card transactions

### Order Display
- [ ] Order detail page shows PO number if provided
- [ ] Order detail works without PO number
- [ ] Orders list shows PO inline (if implemented)
- [ ] PO appears in confirmation toast

### Edge Cases
- [ ] Long PO numbers display correctly
- [ ] Special characters (allowed set) work
- [ ] Spaces preserved in PO number
- [ ] Multiple users can view order with PO

## Files to Modify

1. `app/routes/checkout.tsx` - PO input UI and submit handler
2. `app/lib/rest/api.server.ts` - Send `purchase_order_number` in `placeOrder`
3. `app/routes/api.checkout.tsx` - API validation and handling
4. `app/lib/types/index.ts` - Add purchaseOrderNumber to Order type
5. `app/lib/rest/adapters.ts` - Map `purchase_order_number` in `toOrder`
6. `app/routes/orders.tsx` - Optional orders list enhancement
7. `app/routes/orders.$id.tsx` - Order detail page (create if needed)

## Backend Requirements

The Storefront REST API must support:
- `purchaseOrderNumber: String` parameter in `createOrderAndPay` mutation
- `purchaseOrderNumber` field in `SalesOrder` type
- Database column for storing PO numbers
- Return `purchaseOrderNumber` in order queries

## Estimated Effort

- UI Implementation: 1 hour
- Backend Integration: 1.5 hours
- Order Display: 1 hour
- Testing: 1 hour
- **Total: 4.5 hours** (excluding backend schema changes)

## Validation Rules

- **Pattern:** `/^[a-zA-Z0-9\s\-_]+$/`
- **Max Length:** 50 characters
- **Required:** No (optional field)
- **Trimming:** Yes, whitespace trimmed before submission
- **Display:** Monospace font for clarity

## Accessibility

- Proper `<Label htmlFor>` association
- `aria-invalid` attribute when errors present
- Error messages announced to screen readers
- Helper text with `aria-describedby` (optional)
- Adequate tap target size on mobile

## Status

**Proposed** - Ready for implementation. Requires the Storefront REST API to accept `purchase_order_number` on `POST /orders` and return it on orders.
