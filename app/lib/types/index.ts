// ============================================
// Account Types
// ============================================

export interface Account {
  onlineStoreName?: string | null;
  brandingLogoThumbUrl?: string | null;
  locations?: Location[] | null;
  onlineStoreMode?: string | null;
  name?: string | null;
  stripeConnectedAccountId?: string | null;
  shippingEnabled?: boolean | null;
}

// ============================================
// Location Types
// ============================================

export interface Address {
  id?: string | null;
  address1?: string | null;
  address2?: string | null;
  city?: string | null;
  state?: string | null;
  company?: string | null;
  countryCode?: string | null;
  name?: string | null;
  zipCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  phone?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}

export interface Location {
  id?: string | null;
  name?: string | null;
  address?: Address | null;
  phoneNumber?: string | null;
  faxPhoneNumber?: string | null;
}

export interface LocationSelection {
  location: Location;
  addressType: "pick_up" | "ship" | "delivery";
}

// ============================================
// User Types
// ============================================

export interface User {
  id?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  intercomId?: string;
  businessName?: string;
  phoneNumber?: string;
  availableCredit?: number;
  companyContacts?: CompanyContact[];
  addresses?: Address[];
  creditTerms?: CreditTerms;
}

export interface CompanyContact {
  id: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  role?: string;
  notes?: string;
  contactable?: {
    id: string;
    businessName?: string;
  };
}

export interface CreditTerms {
  id?: string;
  limit?: number;
  onHold?: boolean;
  term?: string;
}

export interface Company {
  id: string;
  businessName?: string;
}

// ============================================
// Product Types
// ============================================

export type AvailabilityStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export interface Product {
  id?: string | null;
  sku?: string | null;
  price?: number | null;
  defaultPrice?: number | null;
  inventoryAvailable?: number | null;
  availability?: AvailabilityStatus | null;
  canBeShipped?: boolean | null;
  options?: string[] | null;
  mainPhoto?: ProductPhoto | null;
  product?: {
    title?: string;
    description?: string;
  };
  locationVariants?: LocationVariant[];
}

export interface ProductPhoto {
  id?: string | null;
  url?: string | null;
  thumbUrl?: string | null;
}

export interface LocationVariant {
  location: Location;
  price?: number;
  defaultPrice?: number;
  inventoryAvailable?: number;
  availability?: AvailabilityStatus;
}

export interface ProductsResponse {
  items: Product[];
  totalCount: number | null;
  hasMore: boolean;
  nextCursor: string | null;
}

// ============================================
// Cart Types
// ============================================

export interface CartItem {
  variantId: string;  // Primary key - unique identifier for cart items
  cartLineItemId?: string;  // Optional - server-side ID when synced
  name: string;
  sku?: string;
  price: number;
  quantity: number;
  stock: number;
  availability?: AvailabilityStatus;
  canBeShipped?: boolean;
  imageUrl?: string | null;
  locationId?: string;
  locationName?: string;
  options?: string[];
}

export interface Cart {
  id?: string;
  items: CartItem[];
  totalItems: number;
  subtotal: number;
  isEmpty: boolean;
}

// ============================================
// Order Types
// ============================================

export type FinancialStatus =
  | "pending"
  | "paid"
  | "partially_paid"
  | "refunded"
  | "voided";

export type FulfillmentStatus =
  | "unfulfilled"
  | "fulfilled"
  | "partially_fulfilled"
  | "scheduled";

export type DraftStatus =
  | "draft"
  | "ordered"
  | "sent"
  | "expired"
  | "archived";

export type SalesOrderStatus =
  | "ordered"
  | "on_hold"
  | "fulfilled"
  | "cancelled";

export interface Order {
  id: string;
  number?: string;
  formattedNumber?: string;
  isDraft?: boolean;
  cancelled?: boolean;
  status?: string;
  financialStatus?: FinancialStatus;
  fulfillmentStatus?: FulfillmentStatus;
  draftStatus?: DraftStatus;
  destinationType?: "pick_up" | "ship" | "delivery";
  createdAt?: string;

  // Totals
  subtotal?: number;
  totalTax?: number;
  totalShipping?: number;
  totalPayments?: number;
  total?: number;
  balanceDue?: number;

  // Relations
  lineItems?: OrderLineItem[];
  location?: Location;
  destinationAddress?: Address;
  billingAddress?: Address;
  stripePaymentLink?: string;
  shippingDescription?: string;
}

export interface OrderLineItem {
  id: string;
  sku?: string;
  description?: string;
  quantity?: number;
  unitPrice?: number;
  totalPrice?: number;
  variant?: Product;
}

export interface DraftOrder {
  id: string;
  formattedNumber?: string;
  draftStatus?: DraftStatus;
  createdAt?: string;
  total?: number;
  lineItems?: DraftOrderLineItem[];
}

export interface DraftOrderLineItem {
  id: string;
  sku?: string;
  description?: string;
  quantity?: number;
  unitPrice?: number;
}

// ============================================
// Pagination Types
// ============================================

export interface Paging {
  hasMore: boolean;
  nextCursor?: string | null;
}

// ============================================
// Checkout Types
// ============================================

export type FulfillmentType = "pick_up" | "ship" | "delivery";

export interface CheckoutState {
  fulfillmentType: FulfillmentType;
  locationId?: string;
  shippingAddressId?: string;
  shippingRateId?: string;
}

export interface ShippingRate {
  id: string;
  description?: string;
  price: number;
}

export interface CheckoutOptions {
  shippingEnabled: boolean;
  shippingRates: ShippingRate[];
  locations: {
    id: string;
    pickUpCartEnabled: boolean;
  }[];
}
