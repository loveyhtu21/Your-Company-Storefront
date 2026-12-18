// Response shapes of the Skutally Storefront REST API (`/storefront/v1`),
// for the endpoints the storefront calls so far. Money is
// `{ amount: "54.99", currency: "USD" }`; every resource carries `type`.

export interface RestMoney {
  amount: string;
  currency: string;
}

export interface RestAddress {
  id: string;
  type: "address";
  name: string | null;
  first_name: string | null;
  last_name: string | null;
  company: string | null;
  address1: string;
  address2: string | null;
  city: string;
  state: string;
  zip_code: string;
  country_code: string;
  phone: string | null;
  latitude: string | null;
  longitude: string | null;
  is_primary: boolean | null;
}

export interface RestPaymentMethod {
  id: string;
  name: string | null;
  label: string | null;
  last_4: string | null;
  account_type: string | null;
  payment_method_type: string | null;
}

export interface RestContact {
  id: string;
  email: string | null;
  company: { business_name: string | null } | null;
  /** Only on GET /me: the person who signed in. */
  customer?: RestCustomer | null;
}

export interface RestCustomer {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone_number: string | null;
  business_name: string | null;
  available_credit: RestMoney | null;
  credit_terms: { id: string; limit: RestMoney; term: string; on_hold: boolean } | null;
  company_contacts: RestContact[];
  addresses: RestAddress[];
  payment_methods: RestPaymentMethod[];
}

export interface RestSession {
  access_token: string;
  access_token_expires_at: string;
  refresh_token: string;
  refresh_token_expires_at: string;
  customer: RestCustomer;
  contact: RestContact | null;
}

export interface RestLocation {
  id: string;
  name: string;
  address: RestAddress | null;
}

export interface RestStorefront {
  payment_provider: string | null;
  stripe_publishable_key: string | null;
  stripe_connected_account_id: string | null;
  north_payment_method_id: string | null;
  locations: RestLocation[];
}

export interface RestMe {
  customer: RestCustomer;
  contact: RestContact | null;
}
