/**
 * API Service Adapter for Hoagy House Chicago.
 * Connects the React/Vite storefront to the Django REST API.
 */

export const API_BASE_URL =
  (import.meta as any).env?.VITE_API_BASE_URL || "http://localhost:8001/api";

export const BACKEND_ORIGIN = API_BASE_URL.replace(/\/api(\/v\d+)?\/?$/, "");

/**
 * Resolves any image path returned by backend or local assets into a clean browser-safe src URL.
 */
export function resolveMediaUrl(path?: string | null): string {
  if (!path) return "";
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  if (path.startsWith("/media/")) return `${BACKEND_ORIGIN}${path}`;
  return path.startsWith("/") ? path : `/${path}`;
}

export interface APICategory {
  id: string;
  slug: string;
  name: string;
  icon: string;
  imageUrl?: string;
  sortOrder: number;
  itemCount: number;
}

export interface APIProductVariant {
  id: number;
  name: string;
  priceCents: number;
  numericPrice: number;
  formattedPrice: string;
  isDefault: boolean;
  isAvailable: boolean;
  sortOrder: number;
}

export interface APIModifierOption {
  id: number;
  name: string;
  imageUrl?: string;
  priceCents: number;
  priceAdjustment: number;
  formattedPrice: string;
  isDefault?: boolean;
  isAvailable: boolean;
}

export interface APIModifierGroup {
  id: number;
  name: string;
  selectionType: "SINGLE" | "MULTI";
  isRequired: boolean;
  minRequired: number;
  maxAllowed: number;
  options: APIModifierOption[];
}

export interface APIProduct {
  id: number;
  slug: string;
  clover_id?: string;
  name: string;
  category: string;
  categorySlug: string;
  categoryName?: string;
  subCategory?: string;
  shortDescription?: string;
  details?: string;
  description?: string;
  highlights?: string[];
  ingredients?: string;
  dietaryNotes?: string;
  prepTimeMinutes?: number;
  price: string;
  numericPrice: number;
  price_cents: number;
  img: string;
  images?: Array<{ id: number; url: string; altText?: string; isPrimary?: boolean; sortOrder?: number }>;
  variants?: APIProductVariant[];
  isInStock: boolean;
  isPopular?: boolean;
  isHalalCertified?: boolean;
  modifierGroups?: APIModifierGroup[];
}

export interface CartCalculationSummary {
  subtotalCents: number;
  subtotal: number;
  discountCents: number;
  discountAmount: number;
  couponCode: string | null;
  subtotalAfterDiscountCents: number;
  subtotalAfterDiscount: number;
  taxRate: number;
  taxRatePercentage: number;
  taxCents: number;
  taxAmount: number;
  deliveryFeeCents: number;
  deliveryFee: number;
  tipCents: number;
  tipAmount: number;
  grandTotalCents: number;
  grandTotal: number;
}

export interface CartCalculationResult {
  valid: boolean;
  fulfillmentType: "PICKUP" | "DELIVERY";
  deliveryDistanceMiles: number;
  deliveryLatitude?: number | null;
  deliveryLongitude?: number | null;
  distanceMethod?: string;
  matchedAddress?: string;
  maxAllowedMiles: number;
  deliveryEligible: boolean;
  deliveryMessage: string;
  summary: CartCalculationSummary;
  warnings: string[];
}

export interface PaymentConfig {
  apiAccessKey: string;
  merchantId: string;
  env: string;
  sdkUrl: string;
  paymentFlow?: string;
  hostedCheckoutSupported?: boolean;
  taxRate: number;
  taxRatePercent?: number;
  deliveryRadiusMiles: number;
  deliveryFee: number;
  minDeliverySubtotal?: number;
}

export class APIError extends Error {
  status: number;
  data: any;
  constructor(message: string, status: number, data: any = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

/**
 * Generic JSON request wrapper
 */
async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  _retried = false
): Promise<T> {
  const base = API_BASE_URL.replace(/\/+$/, "");
  const path = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const url = `${base}${path}`;

  const token =
    typeof window !== "undefined" ? localStorage.getItem("hoagy_access_token") : null;

  const defaultHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const response = await fetch(url, {
    ...options,
    headers: {
      ...defaultHeaders,
      ...(options.headers as Record<string, string>),
    },
    credentials: "include",
  });

  const body = await response.json().catch(() => ({}));

  // Recover transparently from stale/expired access tokens stored in localStorage
  if (response.status === 401 && token && !_retried && !path.includes("/auth/token/refresh/")) {
    const refreshToken =
      typeof window !== "undefined" ? localStorage.getItem("hoagy_refresh_token") : null;

    if (refreshToken) {
      try {
        const refreshRes = await fetch(`${base}/auth/token/refresh/`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh: refreshToken }),
        });
        if (refreshRes.ok) {
          const refreshData = await refreshRes.json();
          if (refreshData?.access) {
            localStorage.setItem("hoagy_access_token", refreshData.access);
            if (refreshData.refresh) {
              localStorage.setItem("hoagy_refresh_token", refreshData.refresh);
            }
            return apiRequest<T>(endpoint, options, true);
          }
        }
      } catch {
        // Fall through to clearing invalid tokens
      }
    }

    if (typeof window !== "undefined") {
      localStorage.removeItem("hoagy_access_token");
      localStorage.removeItem("hoagy_refresh_token");
    }
    return apiRequest<T>(endpoint, options, true);
  }

  if (!response.ok) {
    const message =
      body.message ||
      body.error ||
      body.detail ||
      `Request failed with status ${response.status}`;
    throw new APIError(message, response.status, body);
  }

  return body as T;
}

// ----------------- CATALOG -----------------
export async function getCategories(): Promise<APICategory[]> {
  return apiRequest<APICategory[]>("/catalog/categories/");
}

export async function getProducts(categorySlug?: string, search?: string): Promise<APIProduct[]> {
  const params = new URLSearchParams();
  if (categorySlug && categorySlug !== "all") {
    params.set("category", categorySlug);
  }
  if (search) {
    params.set("search", search);
  }
  const query = params.toString() ? `?${params.toString()}` : "";
  return apiRequest<APIProduct[]>(`/catalog/products/${query}`);
}

export async function getProductDetail(lookup: number | string): Promise<APIProduct> {
  return apiRequest<APIProduct>(`/catalog/products/${lookup}/`);
}

// ----------------- CART & CHECKOUT -----------------
export async function calculateCart(payload: {
  items: Array<{
    productId: number | string;
    variantId?: number;
    name?: string;
    quantity: number;
    selectedOptions?: string[];
    modifier_ids?: number[];
  }>;
  fulfillmentType: "PICKUP" | "DELIVERY";
  deliveryAddress?:
    | { street?: string; city?: string; state?: string; zipCode?: string; latitude?: number; longitude?: number }
    | string;
  couponCode?: string;
  tipAmount?: number;
}): Promise<CartCalculationResult> {
  return apiRequest<CartCalculationResult>("/cart/calculate/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function validateCoupon(code: string, subtotal: number): Promise<{
  valid: boolean;
  code: string;
  discountType: string;
  discountValue: number;
  discountAmount: number;
  message: string;
}> {
  return apiRequest("/cart/validate-coupon/", {
    method: "POST",
    body: JSON.stringify({ code, subtotal }),
  });
}

export async function reverseGeocodeLocation(
  latitude: number,
  longitude: number
): Promise<{
  valid: boolean;
  deliveryEligible: boolean;
  distanceMiles: number;
  maxAllowedMiles: number;
  latitude: number | null;
  longitude: number | null;
  street: string;
  city: string;
  state: string;
  zipCode: string;
  matchedAddress: string;
  message: string;
}> {
  return apiRequest("/cart/reverse-geocode/", {
    method: "POST",
    body: JSON.stringify({ latitude, longitude }),
  });
}

export async function createCheckoutOrder(orderData: {
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  fulfillment_type: "PICKUP" | "DELIVERY";
  delivery_address?:
    | string
    | { street?: string; city?: string; state?: string; zipCode?: string; latitude?: number; longitude?: number };
  coupon_code?: string;
  order_notes?: string;
  items: Array<{
    productId: number | string;
    variantId?: number;
    name?: string;
    quantity: number;
    selectedOptions?: string[];
    modifier_ids?: number[];
  }>;
}): Promise<{
  orderId: number;
  orderNumber: string;
  fulfillmentType: "PICKUP" | "DELIVERY";
  deliveryDistanceMiles: number;
  summary: CartCalculationSummary;
  cents: {
    subtotalCents: number;
    discountCents: number;
    taxCents: number;
    deliveryFeeCents: number;
    grandTotalCents: number;
  };
  status: string;
  paymentStatus: string;
}> {
  return apiRequest("/cart/checkout-order/", {
    method: "POST",
    body: JSON.stringify(orderData),
  });
}

// ----------------- PAYMENTS -----------------
export async function getPaymentConfig(): Promise<PaymentConfig> {
  return apiRequest<PaymentConfig>("/payments/config/");
}

export async function processCharge(chargeData: {
  source: string;
  amount_cents: number;
  order_id?: number;
  idempotency_key?: string;
}): Promise<{
  success: boolean;
  charge_id: string;
  status: string;
  message: string;
  order_id?: number;
  card_brand?: string;
  card_last4?: string;
}> {
  return apiRequest("/payments/charge/", {
    method: "POST",
    body: JSON.stringify(chargeData),
  });
}

export async function createHostedCheckout(payload: {
  order_id: number;
  order_number?: string;
  success_url?: string;
  failure_url?: string;
  cancel_url?: string;
}): Promise<{
  success: boolean;
  checkoutUrl: string;
  checkoutSessionId: string;
  hasHttpsRedirect: boolean;
  orderId: number;
  orderNumber: string;
  env: string;
}> {
  return apiRequest("/payments/hosted-checkout/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function verifyHostedCheckout(payload: {
  order_id?: number;
  order_number?: string;
  checkout_session_id?: string;
  clover_payment_id?: string;
  clover_order_id?: string;
}): Promise<{
  paid: boolean;
  status: string;
  paymentStatus: string;
  order?: any;
}> {
  return apiRequest("/payments/hosted-checkout/verify/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ----------------- ORDERS -----------------
export async function getOrderDetail(lookup: number | string): Promise<any> {
  return apiRequest(`/orders/${lookup}/`);
}

export async function getOrderHistory(email?: string, lookup?: string): Promise<any[]> {
  const params = new URLSearchParams();
  if (email) params.set("email", email);
  if (lookup) params.set("lookup", lookup);
  const query = params.toString() ? `?${params.toString()}` : "";
  return apiRequest(`/orders/history/${query}`);
}

// ----------------- AUTHENTICATION -----------------
export async function authenticateWithGoogle(idToken: string): Promise<any> {
  const res = await apiRequest<any>("/auth/google/", {
    method: "POST",
    body: JSON.stringify({ id_token: idToken }),
  });
  if (res.access && typeof window !== "undefined") {
    localStorage.setItem("hoagy_access_token", res.access);
    if (res.refresh) localStorage.setItem("hoagy_refresh_token", res.refresh);
    if (res.user?.email) localStorage.setItem("hoagy_user_email", res.user.email);
  }
  return res;
}

export async function loginWithEmailAPI(email: string, password: string): Promise<any> {
  const res = await apiRequest<any>("/auth/login/", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  if (res.access && typeof window !== "undefined") {
    localStorage.setItem("hoagy_access_token", res.access);
    if (res.refresh) localStorage.setItem("hoagy_refresh_token", res.refresh);
    if (res.user?.email) localStorage.setItem("hoagy_user_email", res.user.email);
  }
  return res;
}

export async function registerWithEmailAPI(payload: {
  email: string;
  password: string;
  full_name?: string;
  phone_number?: string;
}): Promise<any> {
  const res = await apiRequest<any>("/auth/register/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (res.access && typeof window !== "undefined") {
    localStorage.setItem("hoagy_access_token", res.access);
    if (res.refresh) localStorage.setItem("hoagy_refresh_token", res.refresh);
    if (res.user?.email) localStorage.setItem("hoagy_user_email", res.user.email);
  }
  return res;
}

export async function getCurrentUser(): Promise<any> {
  return apiRequest("/auth/me/");
}

export async function updateProfileAPI(payload: {
  full_name?: string;
  phone_number?: string;
}): Promise<any> {
  return apiRequest("/auth/profile/", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function listSavedAddresses(): Promise<any[]> {
  return apiRequest("/auth/addresses/");
}

export async function createSavedAddress(payload: {
  label: string;
  street_address: string;
  apartment_suite?: string;
  city?: string;
  state?: string;
  postal_code: string;
  delivery_notes?: string;
  latitude?: number | null;
  longitude?: number | null;
  is_default?: boolean;
}): Promise<any> {
  return apiRequest("/auth/addresses/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function setDefaultSavedAddress(id: number): Promise<any> {
  return apiRequest(`/auth/addresses/${id}/set-default/`, {
    method: "POST",
  });
}

export async function deleteSavedAddress(id: number): Promise<void> {
  const base = API_BASE_URL.replace(/\/+$/, "");
  const token = typeof window !== "undefined" ? localStorage.getItem("hoagy_access_token") : null;
  const resp = await fetch(`${base}/auth/addresses/${id}/`, {
    method: "DELETE",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: "include",
  });
  if (!resp.ok) throw new Error("Failed to remove saved address.");
}

export async function logoutUser(): Promise<any> {
  if (typeof window !== "undefined") {
    localStorage.removeItem("hoagy_access_token");
    localStorage.removeItem("hoagy_refresh_token");
  }
  return apiRequest("/auth/logout/", { method: "POST" });
}

// ----------------- HOMEPAGE CMS -----------------
export interface HomepageCategoryCardData {
  id: string;
  targetSubCategory?: string;
  nameLine1: string;
  nameLine2: string;
  fullName: string;
  img: string;
  particles: any[];
  displayOrder: number;
}

export interface HomepageContentPayload {
  siteSettings: {
    brand_name: string;
    tagline: string;
    phone_display: string;
    phone_href: string;
    email: string;
    address_line: string;
    mon_thu_hours: string;
    fri_sat_hours: string;
    sunday_hours: string;
    doordash_url: string;
    ubereats_url: string;
  } | null;
  hero: {
    badge_text: string;
    heading_lead: string;
    heading_accent: string;
    subtext: string;
    heroImageUrl: string;
    primary_cta_label: string;
    secondary_cta_label: string;
    trust_pills: string[];
  } | null;
  about: {
    eyebrow: string;
    heading: string;
    description: string;
    aboutImageUrl: string;
    highlights: string[];
    closing_quote: string;
  } | null;
  homepageCategories: HomepageCategoryCardData[];
  banners: Array<{
    id: number;
    title: string;
    message: string;
    imageUrl: string;
    cta_label: string;
    cta_link: string;
  }>;
}

export async function getHomepageContent(): Promise<HomepageContentPayload> {
  return apiRequest<HomepageContentPayload>("/content/homepage/");
}
