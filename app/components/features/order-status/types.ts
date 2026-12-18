export interface OrderStatusOrder {
  id: string;
  number?: string;
  formattedNumber?: string;
  isDraft?: boolean;
  cancelled?: boolean;
  status?: string;
  financialStatus?: string;
  fulfillmentStatus?: string;
  draftStatus?: string;
  destinationType?: "pick_up" | "ship" | "delivery";
  createdAt?: string;

  // Totals
  subtotal?: number;
  totalTax?: number;
  totalShipping?: number;
  totalPayments?: number;
  total?: number;
  balanceDue?: number;
  taxesIncluded?: boolean;
  totalLineItems?: number;

  // Relations
  lineItems?: OrderLineItem[];
  location?: OrderLocation;
  destinationAddress?: OrderAddress;
  billingAddress?: OrderAddress;
  shippingDescription?: string;

  // Customer
  customer?: OrderCustomer;

  // Payment
  paymentTerm?: {
    id: string;
    statusI18n?: string;
    titleI18n?: string;
  };
  payments?: OrderPayment[];
}

export interface OrderPayment {
  id: string;
  // One of: pending | completed | failed | cancelled | timeout
  state?: string;
  amount?: number;
}

export interface OrderLineItem {
  id: string;
  sku?: string;
  description?: string;
  quantity: number;
  unitPrice: number;
  totalPrice?: number;
  variant?: {
    id: string;
    sku?: string;
    defaultPrice?: number;
    price?: number;
    inventoryAvailable?: number;
    state?: string;
    options?: string[];
    weight?: number;
    weightUnit?: string;
    height?: number;
    width?: number;
    length?: number;
    dimensionUnit?: string;
    crossReferences?: string[];
    mainPhoto?: {
      id: string;
      thumbUrl?: string;
      url?: string;
    } | null;
    product?: {
      id: string;
      title?: string;
      description?: string;
    };
  };
}

export interface OrderAddress {
  id?: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  address1: string;
  address2?: string;
  city: string;
  state: string;
  zipCode: string;
  countryCode?: string;
  phone?: string;
  latitude?: number | string | null;
  longitude?: number | string | null;
}

export interface OrderLocation {
  id: string;
  name: string;
  phoneNumber?: string;
  faxPhoneNumber?: string;
  address?: OrderAddress;
}

export interface OrderCustomer {
  id: string;
  email?: string;
  businessName?: string;
  firstName?: string;
  lastName?: string;
  availableCredit?: number;
  creditTerms?: {
    id: string;
    limit?: number;
    onHold?: boolean;
    term?: string;
  } | null;
}
