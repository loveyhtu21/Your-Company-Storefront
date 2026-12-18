# Full B2B Feature Set

## Overview

Comprehensive B2B e-commerce capabilities including company accounts, credit terms, purchase orders, approval workflows, and enterprise pricing. This is a high-level planning document for the complete B2B transformation.

## Business Value

- Enables enterprise and wholesale customer acquisition
- Supports complex organizational purchasing workflows
- Provides competitive parity with B2B e-commerce leaders
- Opens revenue from larger order values and repeat business

## Feature Categories

### 1. Company Accounts
- Company registration and verification
- Multiple users per company
- Role-based permissions (buyer, approver, admin)
- Company address book

### 2. Credit Terms & Invoicing
- Net 30/60/90 payment terms
- Credit limits per company
- Invoice payment via portal
- Statement generation

### 3. Purchase Orders
- PO number field at checkout
- PO attachment upload
- PO-based approval routing
- PO history and tracking

### 4. Approval Workflows
- Configurable spend limits per user
- Multi-level approval chains
- Email notifications to approvers
- Approval queue dashboard

### 5. Enterprise Pricing
- Customer-specific pricing tiers
- Contract pricing
- Volume discounts
- Negotiated prices

### 6. Quotes & RFQ
- Request for quote workflow
- Quote creation and sending
- Quote acceptance → order conversion
- Quote expiration management

## Acceptance Criteria (High-Level)

- [ ] Company registration flow with verification
- [ ] User invitation and role assignment
- [ ] Credit application and approval process
- [ ] PO number capture at checkout
- [ ] Approval workflow for orders over threshold
- [ ] Customer-specific pricing display
- [ ] RFQ submission and management
- [ ] Company admin dashboard

---

# AI Agent Implementation Guide

## Architecture Overview

B2B features require significant backend support. This document outlines frontend requirements assuming backend APIs exist.

### Data Model Extensions

```typescript
interface Company {
  id: string;
  name: string;
  taxId?: string;
  creditLimit: number;
  creditTerms: 'cod' | 'net_30' | 'net_60' | 'net_90';
  status: 'pending' | 'approved' | 'suspended';
}

interface CompanyUser {
  id: string;
  userId: string;
  companyId: string;
  role: 'buyer' | 'approver' | 'admin';
  spendLimit?: number;
}

interface PurchaseOrder {
  id: string;
  orderId: string;
  poNumber: string;
  attachment?: string;
  status: 'submitted' | 'approved' | 'rejected';
}

interface ApprovalRequest {
  id: string;
  orderId: string;
  requesterId: string;
  approverId: string;
  amount: number;
  status: 'pending' | 'approved' | 'rejected';
}
```

## Implementation Phases

### Phase 1: Foundation
- Company registration and verification
- Multi-user accounts
- Basic role permissions

### Phase 2: Purchasing
- PO number capture
- Approval workflows
- Credit terms display

### Phase 3: Pricing
- Customer-specific pricing
- Volume discounts
- Quote management

### Phase 4: Advanced
- Credit application
- Invoice portal
- Analytics dashboard

## File Locations (Phase 1)

### New Files

| File | Purpose |
|------|---------|
| `app/routes/company.register.tsx` | Company registration flow |
| `app/routes/company.dashboard.tsx` | Company admin dashboard |
| `app/routes/company.users.tsx` | User management |
| `app/components/features/b2b/company-switcher.tsx` | Switch between companies |
| `app/lib/stores/company.ts` | Company state management |

### Files to Modify

| File | Changes |
|------|---------|
| `app/routes/checkout.tsx` | Add PO number field, approval check |
| `app/components/features/product-card.tsx` | Show customer-specific pricing |
| `app/routes/account.tsx` | Company section for B2B users |

## UI Considerations

- B2B features should be conditionally shown based on user/company type
- Clear distinction between personal and company purchases
- Approval status visible throughout checkout
- Company branding in company admin area

## Dependencies

- Backend: Company management APIs
- Backend: Credit/invoicing system
- Backend: Approval workflow engine
- Integration: Credit check service (optional)

## Testing Checklist

- [ ] Company can be registered
- [ ] Users can be invited to company
- [ ] Roles restrict access appropriately
- [ ] PO number saved with order
- [ ] Approval workflow triggers for high-value orders
- [ ] Customer pricing displays correctly
- [ ] Credit terms shown at checkout
