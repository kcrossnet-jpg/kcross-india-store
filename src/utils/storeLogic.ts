import {
  FREE_SHIPPING_THRESHOLD,
  OFFERS,
  STANDARD_SHIPPING_FEE,
} from '../data/catalog.ts';
import type {
  ActiveView,
  BrandInfo,
  CartItem,
  CategoryId,
  OrderEmailNotification,
  OrderRecord,
  OrderStatusEvent,
  OrderTimelineStage,
  PaymentVerificationInput,
  Product,
  RazorpayOrderPayload,
  ServiceBooking,
} from '../types/store.ts';

export interface ProductFilterOptions {
  category: CategoryId;
  subCategory?: string;
  brand?: string;
  query?: string;
  dealOnly?: boolean;
  sortBy?: 'featured' | 'price-asc' | 'price-desc' | 'discount';
}

export interface CartTotals {
  itemCount: number;
  subtotal: number;
  mrpSavings: number;
  couponCode: string | null;
  couponDiscount: number;
  couponError: string | null;
  shippingFee: number;
  amountForFreeShipping: number;
  total: number;
}

export interface CheckoutFormInput {
  customerName: string;
  email: string;
  phoneNumber?: string;
  address: string;
  city: string;
  pinCode: string;
  paymentMethod: 'UPI' | 'Card' | 'COD';
}

export interface BookingFormInput {
  serviceId: string;
  storeId: string;
  date: string;
  timeSlot: string;
  customerName: string;
  email: string;
  phoneNumber: string;
}

export interface ContactFormInput {
  name: string;
  email: string;
  topic: string;
  message: string;
}

export function formatINR(amount: number): string {
  return '₹' + Math.round(amount).toLocaleString('en-IN');
}

export function getLocalIsoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDiscountPercent(price: number, mrp: number | null): number {
  if (!mrp || mrp <= price) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

export function filterProducts(
  products: Product[],
  options: ProductFilterOptions
): Product[] {
  const query = (options.query ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const brandFilter = (options.brand ?? '').trim().toLowerCase();
  const subCat = (options.subCategory ?? '').trim().toLowerCase();

  const filtered = products.filter((product) => {
    if (options.category !== 'all' && product.category !== options.category) {
      return false;
    }
    if (subCat && subCat !== 'all' && product.subCategory.toLowerCase() !== subCat) {
      return false;
    }
    if (brandFilter && brandFilter !== 'all' && product.brand.toLowerCase() !== brandFilter) {
      return false;
    }
    if (options.dealOnly && !product.mrp && product.tag !== 'Weekly Deal') {
      return false;
    }
    if (query) {
      const haystack = [
        product.name,
        product.brand,
        product.subtitle,
        product.category,
        product.subCategory,
        product.description,
        ...product.keyIngredients,
      ]
        .join(' ')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }
    return true;
  });

  const sortBy = options.sortBy ?? 'featured';
  if (sortBy === 'price-asc') {
    return [...filtered].sort((a, b) => a.price - b.price);
  }
  if (sortBy === 'price-desc') {
    return [...filtered].sort((a, b) => b.price - a.price);
  }
  if (sortBy === 'discount') {
    return [...filtered].sort(
      (a, b) => getDiscountPercent(b.price, b.mrp) - getDiscountPercent(a.price, a.mrp)
    );
  }
  return filtered;
}

export function calculateCartTotals(
  items: CartItem[],
  rawCouponCode?: string | null
): CartTotals {
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const mrpSavings = items.reduce((sum, item) => {
    if (!item.mrp || item.mrp <= item.price) return sum;
    return sum + (item.mrp - item.price) * item.quantity;
  }, 0);

  const nonGiftSubtotal = items.reduce(
    (sum, item) => (item.isGiftCard ? sum : sum + item.price * item.quantity),
    0
  );

  const normalizedCode = (rawCouponCode ?? '').trim().toUpperCase();
  let couponCode: string | null = null;
  let couponDiscount = 0;
  let couponError: string | null = null;

  if (normalizedCode) {
    const offer = OFFERS.find((o) => o.code === normalizedCode);
    if (!offer) {
      couponError = `Coupon "${normalizedCode}" is not recognized. Try GLOW15 or BEAUTY500.`;
    } else if (nonGiftSubtotal === 0) {
      couponError = 'Coupons apply to beauty products only (not Gift Cards).';
    } else if (nonGiftSubtotal < offer.minSpend) {
      couponError = `Add ${formatINR(offer.minSpend - nonGiftSubtotal)} more in products to unlock ${offer.code}.`;
    } else {
      couponCode = offer.code;
      couponDiscount =
        offer.discountType === 'percent'
          ? Math.round((nonGiftSubtotal * offer.discountValue) / 100)
          : Math.min(offer.discountValue, nonGiftSubtotal);
    }
  }

  const merchandiseAfterDiscount = Math.max(0, subtotal - couponDiscount);
  const allGiftCards = items.length > 0 && items.every((item) => item.isGiftCard);
  const shippingFee =
    items.length === 0 || allGiftCards || merchandiseAfterDiscount >= FREE_SHIPPING_THRESHOLD
      ? 0
      : STANDARD_SHIPPING_FEE;

  const amountForFreeShipping =
    allGiftCards || merchandiseAfterDiscount >= FREE_SHIPPING_THRESHOLD
      ? 0
      : FREE_SHIPPING_THRESHOLD - merchandiseAfterDiscount;

  return {
    itemCount,
    subtotal,
    mrpSavings,
    couponCode,
    couponDiscount,
    couponError,
    shippingFee,
    amountForFreeShipping,
    total: merchandiseAfterDiscount + shippingFee,
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PIN_RE = /^[1-9][0-9]{5}$/;

export interface CustomerProfileFormInput {
  displayName: string;
  email?: string;
  phoneNumber?: string;
  defaultAddress: string;
  defaultCity: string;
  defaultPinCode: string;
}

export function validateEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

export function normalizeIndianPhoneNumber(raw: string): string {
  return normalizePhoneNumberWithCountry(raw, '+91');
}

export function normalizePhoneNumberWithCountry(raw: string, countryDialCode = '+91'): string {
  const cleaned = raw.replace(/[\s()-]/g, '').trim();
  if (!cleaned) return '';
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) return cleaned;
  const dial = countryDialCode.startsWith('+') ? countryDialCode : `+${countryDialCode}`;
  const dialDigits = dial.replace(/\D/g, '');
  if (dialDigits === '91') {
    if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
    if (/^0[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned.slice(1)}`;
    if (/^91[6-9]\d{9}$/.test(cleaned)) return `+${cleaned}`;
    return '';
  }
  const nationalDigits = cleaned.replace(/^0+/, '');
  if (!/^\d{6,14}$/.test(nationalDigits)) return '';
  const combined = `+${dialDigits}${nationalDigits}`;
  return /^\+[1-9]\d{7,14}$/.test(combined) ? combined : '';
}

export function validatePhoneNumberInput(raw: string, countryDialCode = '+91'): string | null {
  if (!raw.trim()) {
    return 'Enter your mobile number.';
  }
  const normalized = normalizePhoneNumberWithCountry(raw, countryDialCode);
  if (!normalized) {
    return countryDialCode === '+91'
      ? 'Enter a valid 10-digit Indian mobile number or include country code.'
      : `Enter a valid mobile number for ${countryDialCode} or type full +<country> format.`;
  }
  return null;
}

export function validateOtpCodeInput(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 6) {
    return 'Enter the 6-digit verification code received via SMS.';
  }
  return null;
}

export function validateEmailAuthForm(
  mode: 'signin' | 'register',
  input: { fullName?: string; email: string; password: string }
): Record<string, string> {
  const errors: Record<string, string> = {};
  const email = input.email.trim();
  const password = input.password;

  if (mode === 'register') {
    const name = (input.fullName ?? '').trim();
    if (name.length < 2 || name.length > 120) {
      errors.fullName = 'Enter your full name (2 to 120 characters).';
    }
  }
  if (!EMAIL_RE.test(email) || email.length > 160) {
    errors.email = 'Enter a valid email address.';
  }
  if (password.length < 6) {
    errors.password = 'Password must be at least 6 characters.';
  } else if (password.length > 128) {
    errors.password = 'Keep password under 128 characters.';
  }
  return errors;
}

export function mapFirebaseAuthError(code: string, hostname = ''): string {
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in popup was closed before completing login.';
    case 'auth/popup-blocked':
      return 'Popup blocked by browser. Please allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
    case 'auth/app-not-authorized':
      return `Domain "${hostname}" is not in Firebase Console -> Authentication -> Settings -> Authorized domains.`;
    case 'auth/web-storage-unsupported':
      return 'Browser storage or third-party cookies are blocked. Enable cookies/storage and try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled yet. Enable Phone, Email/Password, or Google in Firebase Console -> Authentication -> Sign-in method.';
    case 'auth/billing-not-enabled':
      return 'Real SMS verification codes require the Firebase Blaze plan, or add a test number under Firebase Console -> Authentication -> Sign-in method -> Phone -> Phone numbers for testing.';
    case 'auth/invalid-app-credential':
    case 'auth/missing-app-credential':
      return `reCAPTCHA app verification failed for "${hostname || 'this domain'}". Confirm the domain is listed in Firebase Console -> Authentication -> Settings -> Authorized domains.`;
    case 'auth/missing-phone-number':
      return 'Enter your mobile number to receive a verification code.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email under another sign-in method. Please continue with your original provider (Google or Email ID).';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email address or password. Please check and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In with Email ID.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).';
    case 'auth/invalid-phone-number':
      return 'Enter a valid mobile number with country code.';
    case 'auth/invalid-verification-code':
      return 'The 6-digit OTP entered is incorrect. Please check your SMS and try again.';
    case 'auth/code-expired':
    case 'auth/session-expired':
      return 'This verification code has expired. Click Resend Code to request a new SMS code.';
    case 'auth/too-many-requests':
      return 'Too many attempts detected. Please wait a few minutes before trying again.';
    case 'auth/captcha-check-failed':
      return 'reCAPTCHA verification failed. Please wait a moment and request a new OTP.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Firebase Authentication. Check your connection and try again.';
    case 'auth/quota-exceeded':
      return 'SMS OTP daily quota reached. Try Email ID or Google Sign-In.';
    default:
      return code
        ? `Unable to complete sign-in right now (${code}). Please try again.`
        : 'Unable to complete sign-in right now. Please try again.';
  }
}

export function validateCustomerProfileForm(
  form: CustomerProfileFormInput
): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = form.displayName.trim();
  const email = (form.email ?? '').trim();
  const phone = (form.phoneNumber ?? '').trim();
  const addr = form.defaultAddress.trim();
  const city = form.defaultCity.trim();
  const pin = form.defaultPinCode.trim();

  if (name.length < 2 || name.length > 120) {
    errors.displayName = 'Enter a display name between 2 and 120 characters.';
  }
  if (email.length > 0 && (!EMAIL_RE.test(email) || email.length > 160)) {
    errors.email = 'Enter a valid email address (or leave blank).';
  }
  if (phone.length > 0 && !normalizePhoneNumberWithCountry(phone, '+91')) {
    errors.phoneNumber = 'Enter a valid mobile number (or leave blank).';
  }
  if (addr.length > 0 && (addr.length < 5 || addr.length > 300)) {
    errors.defaultAddress = 'Street address must be 5 to 300 characters (or leave blank).';
  }
  if (city.length > 0 && (city.length < 2 || city.length > 80)) {
    errors.defaultCity = 'City must be 2 to 80 characters (or leave blank).';
  }
  if (pin.length > 0 && !PIN_RE.test(pin)) {
    errors.defaultPinCode = 'Enter a valid 6-digit Indian PIN code (e.g. 400050).';
  }
  return errors;
}

export function formatOrderItemsSummary(items: CartItem[]): {
  itemsSummary: string;
  itemCount: number;
} {
  const rawCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const itemCount = Math.max(1, Math.min(100, Math.round(rawCount)));
  const joined = items
    .map((item) => `${item.brand} ${item.name} (${item.variantLabel}) × ${item.quantity}`)
    .join('; ')
    .trim();
  const itemsSummary = (joined || 'Beauty Order Items').slice(0, 600);
  return { itemsSummary, itemCount };
}

export function validateCheckoutForm(
  form: CheckoutFormInput
): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = form.customerName.trim();
  const email = form.email.trim();
  const address = form.address.trim();
  const city = form.city.trim();

  if (name.length < 2 || name.length > 120) {
    errors.customerName = 'Enter your full name (2 to 120 characters).';
  }
  if (!EMAIL_RE.test(email) || email.length > 160) {
    errors.email = 'Enter a valid email address for order confirmation.';
  }
  if (address.length < 5 || address.length > 300) {
    errors.address = 'Enter a street address between 5 and 300 characters.';
  }
  if (city.length < 2 || city.length > 80) {
    errors.city = 'Enter your city (2 to 80 characters).';
  }
  if (!PIN_RE.test(form.pinCode.trim())) {
    errors.pinCode = 'Enter a valid 6-digit PIN code.';
  }
  if (form.phoneNumber && form.phoneNumber.trim().length > 0) {
    const phoneErr = validatePhoneNumberInput(form.phoneNumber, '+91');
    if (phoneErr) {
      errors.phoneNumber = 'Enter a valid 10-digit mobile number.';
    }
  }
  return errors;
}

export function canPlaceOrder(input: {
  authReady: boolean;
  isAuthenticated: boolean;
  itemCount: number;
}): { allowed: boolean; reason: string | null } {
  if (!input.authReady) {
    return {
      allowed: false,
      reason: 'Checking your customer session. Please wait a moment before ordering.',
    };
  }
  if (!input.isAuthenticated) {
    return {
      allowed: false,
      reason: 'Please sign in to your customer account before placing an order.',
    };
  }
  if (input.itemCount <= 0) {
    return {
      allowed: false,
      reason: 'Your shopping bag is empty.',
    };
  }
  return { allowed: true, reason: null };
}

export function validateBookingForm(
  form: BookingFormInput & { notes?: string },
  minDate = getLocalIsoDate(0)
): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = form.customerName.trim();
  const email = form.email.trim();
  const trimmedDate = form.date.trim();

  if (!form.serviceId) errors.serviceId = 'Select a studio service.';
  if (!form.storeId) errors.storeId = 'Select a flagship store.';
  if (!trimmedDate) {
    errors.date = 'Choose a preferred date.';
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
    errors.date = 'Enter a valid booking date.';
  } else if (trimmedDate < minDate) {
    errors.date = 'Please choose today or an upcoming date.';
  }
  if (!form.timeSlot) errors.timeSlot = 'Choose a time slot.';
  if (name.length < 2 || name.length > 120) {
    errors.customerName = 'Enter your full name (2 to 120 characters).';
  }
  if (!EMAIL_RE.test(email) || email.length > 160) {
    errors.email = 'Enter a valid email address.';
  }
  const phoneError = validatePhoneNumberInput(form.phoneNumber ?? '', '+91');
  if (phoneError) {
    errors.phoneNumber =
      (form.phoneNumber ?? '').trim().length === 0
        ? 'Enter your 10-digit mobile number.'
        : 'Enter a valid 10-digit or +<country> mobile number.';
  }
  if ((form.notes ?? '').trim().length > 400) {
    errors.notes = 'Keep skin/hair notes under 400 characters.';
  }
  return errors;
}

export function validateContactForm(
  form: ContactFormInput
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (form.name.trim().length < 2) errors.name = 'Enter your name.';
  if (!EMAIL_RE.test(form.email.trim())) errors.email = 'Enter a valid email address.';
  if (form.message.trim().length < 10) {
    errors.message = 'Please share at least 10 characters so our team can help.';
  }
  return errors;
}

export function lookupOrder(
  orders: OrderRecord[],
  orderNumber: string,
  authUserUid?: string | null
): OrderRecord | null {
  const normalized = orderNumber.trim().toUpperCase();
  if (!normalized) return null;
  if (authUserUid !== undefined) {
    const cleanUid = (authUserUid ?? '').trim();
    if (!cleanUid) return null;
    return (
      orders.find(
        (o) => o.uid === cleanUid && o.orderNumber.toUpperCase() === normalized
      ) ?? null
    );
  }
  return orders.find((o) => o.orderNumber.toUpperCase() === normalized) ?? null;
}

export const LEGACY_SHARED_USER_STORAGE_KEYS = [
  'bf_orders',
  'bf_order_meta',
  'bf_bookings',
] as const;

export function getUserScopedStorageKey(baseKey: string, uid?: string | null): string | null {
  const cleanKey = baseKey.trim();
  const cleanUid = (uid ?? '').trim();
  if (!cleanKey || !cleanUid) return null;
  return `${cleanKey}::${cleanUid}`;
}

export type OrderMetadataOverride = Partial<
  Pick<
    OrderRecord,
    | 'status'
    | 'paymentRef'
    | 'paymentLabel'
    | 'razorpayOrderId'
    | 'razorpayPaymentId'
    | 'statusHistory'
    | 'emailNotifications'
  >
>;

export function selectUserOnlyOrders(input: {
  authReady: boolean;
  authUserUid?: string | null;
  cloudOrders: OrderRecord[];
  localOrders: OrderRecord[];
  orderOverrides?: Record<string, OrderMetadataOverride>;
}): OrderRecord[] {
  const cleanUid = (input.authUserUid ?? '').trim();
  if (!input.authReady || !cleanUid) {
    return [];
  }

  const map = new Map<string, OrderRecord>();
  for (const ord of input.cloudOrders) {
    if (ord.uid === cleanUid) {
      map.set(ord.orderNumber, ord);
    }
  }
  for (const ord of input.localOrders) {
    if (ord.uid === cleanUid && !map.has(ord.orderNumber)) {
      map.set(ord.orderNumber, ord);
    }
  }

  const overrides = input.orderOverrides ?? {};
  return Array.from(map.values())
    .map((ord) => {
      const override = overrides[ord.orderNumber];
      if (!override) return ord;
      return {
        ...ord,
        ...(override.status ? { status: override.status } : {}),
        ...(override.paymentRef ? { paymentRef: override.paymentRef } : {}),
        ...(override.paymentLabel ? { paymentLabel: override.paymentLabel } : {}),
        ...(override.razorpayOrderId ? { razorpayOrderId: override.razorpayOrderId } : {}),
        ...(override.razorpayPaymentId ? { razorpayPaymentId: override.razorpayPaymentId } : {}),
        ...(override.statusHistory ? { statusHistory: override.statusHistory } : {}),
        ...(override.emailNotifications ? { emailNotifications: override.emailNotifications } : {}),
      };
    })
    .sort((a, b) => b.placedAt.localeCompare(a.placedAt));
}

export function selectUserOnlyBookings(input: {
  authReady: boolean;
  authUserUid?: string | null;
  cloudBookings: ServiceBooking[];
  localBookings: ServiceBooking[];
}): ServiceBooking[] {
  const cleanUid = (input.authUserUid ?? '').trim();
  if (!input.authReady || !cleanUid) {
    return [];
  }
  const map = new Map<string, ServiceBooking>();
  for (const b of input.cloudBookings) {
    if (b.uid === cleanUid) map.set(b.id, b);
  }
  for (const b of input.localBookings) {
    if (b.uid === cleanUid && !map.has(b.id)) map.set(b.id, b);
  }
  return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function generateOrderNumber(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `BF-${num}`;
}

export function formatOrderDate(isoDate: string): string {
  if (!isoDate) return 'Date unavailable';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function findCatalogProductMatch(
  catalog: Product[],
  productId?: string,
  brand?: string,
  name?: string,
  combinedTitle?: string
): Product | undefined {
  if (productId && productId !== 'cloud-summary' && productId !== 'gift-card') {
    const byId = catalog.find((p) => p.id === productId);
    if (byId) return byId;
  }
  const cleanBrand = (brand ?? '').trim().toLowerCase();
  const cleanName = (name ?? '').trim().toLowerCase();
  if (cleanBrand && cleanName) {
    const exact = catalog.find(
      (p) => p.brand.toLowerCase() === cleanBrand && p.name.toLowerCase() === cleanName
    );
    if (exact) return exact;
  }
  const full = (combinedTitle ?? `${brand ?? ''} ${name ?? ''}`).trim().toLowerCase();
  if (!full) return undefined;
  return catalog.find((p) => {
    const label = `${p.brand} ${p.name}`.toLowerCase();
    return full === label || full.includes(label) || label.includes(full);
  });
}

export function resolveOrderItemsWithCatalog(
  items: CartItem[],
  catalog: Product[],
  itemsSummary?: string,
  fallbackItemCount = 1
): CartItem[] {
  const hasRealItems =
    items.length > 0 &&
    !items.every((it) => it.productId === 'cloud-summary');

  if (hasRealItems) {
    return items.map((item) => {
      const matched = findCatalogProductMatch(catalog, item.productId, item.brand, item.name);
      if (!matched) return item;
      return {
        ...item,
        imageUrl: item.imageUrl || matched.imageUrl,
        visualForm: item.visualForm || matched.visualForm,
        surfaceTone: item.surfaceTone || matched.surfaceTone,
        accentTone: item.accentTone || matched.accentTone,
      };
    });
  }

  const summaryText = (itemsSummary || items[0]?.name || '').trim();
  if (!summaryText) return items;

  const segments = summaryText
    .split(/\s*;\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) return items;

  return segments.map((seg, idx): CartItem => {
    const match = seg.match(/^(.*?)\s*\(([^()]+)\)\s*×\s*(\d+)$/);
    const titlePart = (match ? match[1] : seg).trim();
    const variantLabel = (match ? match[2] : fallbackItemCount === 1 ? 'Standard' : `${fallbackItemCount} items`).trim();
    const qty = match ? Math.max(1, Number(match[3]) || 1) : idx === 0 ? Math.max(1, fallbackItemCount) : 1;

    if (/gift card/i.test(titlePart)) {
      return {
        key: `cloud-gift-${idx}`,
        productId: 'gift-card',
        brand: 'kcross india store',
        name: titlePart,
        variantLabel,
        price: 0,
        mrp: null,
        quantity: qty,
        visualForm: 'giftcard',
        surfaceTone: '#FFF3EB',
        accentTone: '#C2410C',
        isGiftCard: true,
      };
    }

    const matched = findCatalogProductMatch(catalog, undefined, undefined, undefined, titlePart);
    if (matched) {
      return {
        key: `cloud-${matched.id}-${idx}`,
        productId: matched.id,
        brand: matched.brand,
        name: matched.name,
        variantLabel,
        price: matched.variants.find((v) => v.label === variantLabel)?.price ?? matched.price,
        mrp: matched.mrp,
        quantity: qty,
        visualForm: matched.visualForm,
        imageUrl: matched.imageUrl,
        surfaceTone: matched.surfaceTone,
        accentTone: matched.accentTone,
      };
    }

    return {
      key: `cloud-summary-${idx}`,
      productId: 'cloud-summary',
      brand: 'kcross india store',
      name: titlePart,
      variantLabel,
      price: 0,
      mrp: null,
      quantity: qty,
      visualForm: 'serum',
      surfaceTone: '#FFF3EB',
      accentTone: '#C2410C',
    };
  });
}

const UPI_VPA_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/;

export function detectCardNetwork(
  cardNumber: string
): 'Visa' | 'Mastercard' | 'RuPay' | 'Amex' | 'Card' {
  const digits = cardNumber.replace(/\D/g, '');
  if (digits.startsWith('4')) return 'Visa';
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^(60|652|653|81|82|508)/.test(digits)) return 'RuPay';
  return 'Card';
}

export function formatCardNumberDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 19);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function formatCardExpiryDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function buildUpiHandleSuggestion(currentUpiId: string, handle: string): string {
  const cleanHandle = handle.startsWith('@') ? handle.trim() : `@${handle.trim()}`;
  const rawPrefix = currentUpiId.split('@')[0] || '';
  const sanitizedBase = rawPrefix.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 64);
  const base = sanitizedBase.length >= 2 ? sanitizedBase : 'customer';
  return `${base}${cleanHandle}`;
}

export function sanitizeMerchantUpiName(
  rawName: unknown,
  fallback = 'kcross india store'
): string {
  if (typeof rawName !== 'string') return fallback;
  const trimmed = rawName.trim().slice(0, 60);
  if (!trimmed) return fallback;
  if (/^(YOUR_|\[YOUR_|MY_|REPLACE_|changeme|undefined|null)/i.test(trimmed)) {
    return fallback;
  }
  if (/^rzp_(test|live)_/i.test(trimmed)) {
    return fallback;
  }
  const hasSpaces = /\s/.test(trimmed);
  const looksLikeOpaqueToken =
    !hasSpaces &&
    trimmed.length >= 10 &&
    /^[A-Za-z0-9_-]+$/.test(trimmed) &&
    /[A-Z]/.test(trimmed) &&
    /[a-z]/.test(trimmed) &&
    /\d/.test(trimmed);
  if (looksLikeOpaqueToken) {
    return fallback;
  }
  return trimmed;
}

export const CARD_PAYMENT_TEMPORARILY_UNAVAILABLE = true;
export const MOBILE_SIGNIN_TEMPORARILY_UNAVAILABLE = false;

export function isAuthMethodAvailable(method: 'mobile' | 'email'): boolean {
  if (method === 'mobile' && MOBILE_SIGNIN_TEMPORARILY_UNAVAILABLE) {
    return false;
  }
  return true;
}

export function resolveAvailableAuthMethod(
  preferred?: 'mobile' | 'email' | null
): 'email' | 'mobile' {
  if (preferred === 'mobile' && !MOBILE_SIGNIN_TEMPORARILY_UNAVAILABLE) {
    return 'mobile';
  }
  return 'email';
}

export function isPaymentMethodAvailable(method: 'UPI' | 'Card' | 'COD'): boolean {
  if (method === 'Card' && CARD_PAYMENT_TEMPORARILY_UNAVAILABLE) {
    return false;
  }
  return true;
}

export function resolveAvailablePaymentMethod(
  preferred?: 'UPI' | 'Card' | 'COD' | null
): 'UPI' | 'COD' {
  if (preferred === 'COD') return 'COD';
  return 'UPI';
}

export function validatePaymentDetails(
  input: PaymentVerificationInput,
  now: Date = new Date()
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (input.method === 'UPI') {
    const mode = input.upiMode ?? 'vpa';
    if (mode === 'qr') {
      if (!input.qrConfirmed) {
        errors.qrConfirmed = 'Confirm that you have completed payment in your UPI app.';
      }
    } else {
      const upiId = (input.upiId ?? '').trim();
      if (!UPI_VPA_RE.test(upiId)) {
        errors.upiId = 'Enter a valid UPI ID (e.g. yourname@okicici or 9876543210@ybl).';
      }
    }
    return errors;
  }

  if (input.method === 'Card') {
    const holder = (input.cardHolder ?? '').trim();
    const digits = (input.cardNumber ?? '').replace(/\D/g, '');
    const expiry = (input.cardExpiry ?? '').trim();
    const cvv = (input.cardCvv ?? '').replace(/\D/g, '');

    if (holder.length < 2 || holder.length > 100) {
      errors.cardHolder = 'Enter the name printed on your card.';
    }
    if (digits.length < 13 || digits.length > 19 || /^(\d)\1+$/.test(digits)) {
      errors.cardNumber = 'Enter a valid 13 to 19-digit debit or credit card number.';
    }
    const expMatch = expiry.match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
    if (!expMatch) {
      errors.cardExpiry = 'Enter expiry as MM/YY.';
    } else {
      const expMonth = Number(expMatch[1]);
      const expYear = 2000 + Number(expMatch[2]);
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      if (expYear < currentYear || (expYear === currentYear && expMonth < currentMonth)) {
        errors.cardExpiry = 'This card has expired. Use a valid expiry date.';
      }
    }
    if (cvv.length < 3 || cvv.length > 4) {
      errors.cardCvv = 'Enter a valid 3 or 4-digit CVV.';
    }
    return errors;
  }

  if (!input.codConfirmed) {
    errors.codConfirmed = 'Confirm doorstep availability for Cash on Delivery.';
  }
  return errors;
}

export function formatMaskedPaymentLabel(input: PaymentVerificationInput): string {
  if (input.method === 'UPI') {
    if ((input.upiMode ?? 'vpa') === 'qr') {
      return 'UPI QR Instant Pay';
    }
    return `UPI (${(input.upiId ?? '').trim()})`;
  }
  if (input.method === 'Card') {
    const digits = (input.cardNumber ?? '').replace(/\D/g, '');
    const last4 = digits.slice(-4) || '0000';
    return `${detectCardNetwork(digits)} •••• ${last4}`;
  }
  return 'Cash / UPI at Doorstep (COD)';
}

export function generatePaymentReference(method: 'UPI' | 'Card' | 'COD'): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  const prefix = method === 'UPI' ? 'UPI' : method === 'Card' ? 'CRD' : 'COD';
  return `${prefix}-${num}`;
}

export const ORDER_TIMELINE_STEPS: Array<{
  status: OrderRecord['status'];
  stage: OrderTimelineStage;
  title: string;
  description: string;
}> = [
  {
    status: 'Confirmed',
    stage: 'Placed',
    title: 'Order Placed',
    description: 'Payment verified and order recorded with fulfillment center.',
  },
  {
    status: 'Packed',
    stage: 'Processing',
    title: 'Processing & Packing',
    description: 'Products inspected for batch authenticity and sealed in cushioned box.',
  },
  {
    status: 'In Transit',
    stage: 'Shipped',
    title: 'Shipped',
    description: 'Handed over to insured courier partner for doorstep delivery.',
  },
  {
    status: 'Delivered',
    stage: 'Delivered',
    title: 'Delivered',
    description: 'Parcel delivered to recipient address.',
  },
];

export function getOrderStageLabel(status: OrderRecord['status']): OrderTimelineStage {
  const match = ORDER_TIMELINE_STEPS.find((s) => s.status === status);
  return match ? match.stage : 'Placed';
}

export function getNextOrderStatus(status: OrderRecord['status']): OrderRecord['status'] | null {
  const idx = ORDER_TIMELINE_STEPS.findIndex((s) => s.status === status);
  if (idx < 0 || idx >= ORDER_TIMELINE_STEPS.length - 1) return null;
  return ORDER_TIMELINE_STEPS[idx + 1].status;
}

export interface TimelineRenderStep extends OrderStatusEvent {
  state: 'completed' | 'current' | 'upcoming';
}

export function getOrderTimeline(order: OrderRecord): TimelineRenderStep[] {
  const currentIdx = Math.max(
    0,
    ORDER_TIMELINE_STEPS.findIndex((s) => s.status === order.status)
  );
  const placedMs = new Date(order.placedAt).getTime();
  const validPlaced = !Number.isNaN(placedMs);

  return ORDER_TIMELINE_STEPS.map((step, idx) => {
    const recorded = order.statusHistory?.find((ev) => ev.status === step.status);
    let state: 'completed' | 'current' | 'upcoming' = 'upcoming';
    if (idx < currentIdx || (idx === currentIdx && step.status === 'Delivered')) {
      state = 'completed';
    } else if (idx === currentIdx) {
      state = 'current';
    }

    let timestamp = recorded?.timestamp || '';
    if (!timestamp && idx <= currentIdx && validPlaced) {
      const offsetHours = idx === 0 ? 0 : idx === 1 ? 4 : idx === 2 ? 18 : 54;
      timestamp = new Date(placedMs + offsetHours * 3600 * 1000).toISOString();
    }

    return {
      status: step.status,
      stage: step.stage,
      title: recorded?.title || step.title,
      description: recorded?.description || step.description,
      timestamp,
      state,
    };
  });
}

export function buildOrderStatusEmailPayload(
  order: OrderRecord,
  targetStatus: OrderRecord['status'] = order.status
): {
  orderNumber: string;
  status: OrderRecord['status'];
  stage: OrderTimelineStage;
  recipientEmail: string;
  customerName: string;
  total: number;
  paymentMethod: OrderRecord['paymentMethod'];
  itemsSummary: string;
  estimatedDelivery: string;
  subject: string;
  previewText: string;
} {
  const stage = getOrderStageLabel(targetStatus);
  const { itemsSummary } = formatOrderItemsSummary(order.items);
  const formattedTotal = formatINR(order.total);
  const recipientEmail = order.email.trim();
  const customerName = order.customerName.trim() || 'Customer';

  let subject = `Order ${order.orderNumber} Placed — kcross india store (${formattedTotal})`;
  let previewText = `Hi ${customerName}, your order ${order.orderNumber} via ${order.paymentMethod} is placed.`;

  if (stage === 'Processing') {
    subject = `Order ${order.orderNumber} is Processing — Quality Check & Packing`;
    previewText = `Your beauty edit for ${order.orderNumber} is now being packed at our Mumbai studio hub.`;
  } else if (stage === 'Shipped') {
    subject = `Order ${order.orderNumber} Shipped — Track Your Parcel`;
    previewText = `Your parcel for ${order.orderNumber} has shipped and is on its way to ${order.city}.`;
  } else if (stage === 'Delivered') {
    subject = `Order ${order.orderNumber} Delivered — Enjoy Your Routine`;
    previewText = `Order ${order.orderNumber} was delivered to your address in ${order.city}.`;
  }

  return {
    orderNumber: order.orderNumber,
    status: targetStatus,
    stage,
    recipientEmail,
    customerName,
    total: order.total,
    paymentMethod: order.paymentMethod,
    itemsSummary,
    estimatedDelivery: order.estimatedDelivery,
    subject,
    previewText,
  };
}

export function createOrderEmailNotificationRecord(
  order: OrderRecord,
  targetStatus: OrderRecord['status'] = order.status,
  channel: OrderEmailNotification['deliveryChannel'] = 'automated-dispatch'
): OrderEmailNotification {
  const payload = buildOrderStatusEmailPayload(order, targetStatus);
  return {
    id: `NTF-${order.orderNumber}-${payload.stage.toUpperCase()}-${Date.now().toString(36)}`,
    orderNumber: payload.orderNumber,
    stage: payload.stage,
    status: payload.status,
    recipientEmail: payload.recipientEmail,
    subject: payload.subject,
    previewText: payload.previewText,
    sentAt: new Date().toISOString(),
    deliveryChannel: channel,
  };
}

export function toRazorpaySubunits(amountInRupees: number): number {
  if (!Number.isFinite(amountInRupees) || amountInRupees <= 0) return 0;
  return Math.round(amountInRupees * 100);
}

export function formatRazorpaySubunitsToINR(paise: number): string {
  if (!Number.isFinite(paise) || paise <= 0) return formatINR(0);
  return formatINR(paise / 100);
}

export function buildRazorpayOrderRequest(params: {
  receipt: string;
  amountInRupees: number;
  customerName?: string;
  email?: string;
  method?: string;
  couponCode?: string | null;
}): {
  amount: number;
  currency: 'INR';
  receipt: string;
  notes: Record<string, string>;
} {
  const cleanReceipt =
    params.receipt
      .trim()
      .replace(/[^A-Za-z0-9_#-]/g, '')
      .slice(0, 40) || 'receipt#1';
  const notes: Record<string, string> = {
    store: 'kcross india store',
  };
  if (params.method?.trim()) notes.method = params.method.trim().slice(0, 24);
  if (params.customerName?.trim()) notes.customer = params.customerName.trim().slice(0, 120);
  if (params.email?.trim()) notes.email = params.email.trim().slice(0, 160);
  if (params.couponCode?.trim()) notes.coupon = params.couponCode.trim().slice(0, 32);

  return {
    amount: toRazorpaySubunits(params.amountInRupees),
    currency: 'INR',
    receipt: cleanReceipt,
    notes,
  };
}

export function isValidRazorpayOrderResponse(data: unknown): data is RazorpayOrderPayload {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<RazorpayOrderPayload>;
  return (
    typeof candidate.id === 'string' &&
    /^order_[A-Za-z0-9]+$/.test(candidate.id) &&
    candidate.entity === 'order' &&
    candidate.currency === 'INR' &&
    typeof candidate.amount === 'number' &&
    candidate.amount > 0 &&
    typeof candidate.receipt === 'string' &&
    (candidate.status === 'created' ||
      candidate.status === 'attempted' ||
      candidate.status === 'paid')
  );
}

export const DEFAULT_MERCHANT_UPI_VPA = 'kcross.net@axl';

export function buildUpiPaymentUri(params: {
  payeeVpa: string;
  payeeName: string;
  amountInRupees: number;
  transactionNote?: string;
  transactionRef?: string;
}): string {
  const pa = params.payeeVpa.trim();
  if (!UPI_VPA_RE.test(pa)) {
    throw new Error('Valid merchant UPI VPA is required.');
  }
  const numericAmount = Number(params.amountInRupees);
  if (!Number.isFinite(numericAmount) || numericAmount < 1) {
    throw new Error('UPI payment requires a payable amount of at least ₹1.');
  }
  const pn = sanitizeMerchantUpiName(params.payeeName, 'kcross india store');
  const am = numericAmount.toFixed(2);
  const tn = (params.transactionNote || 'kcross india store order').trim().slice(0, 80);
  const query = new URLSearchParams({
    pa,
    pn,
    am,
    cu: 'INR',
    tn,
  });
  if (params.transactionRef?.trim()) {
    const cleanRef = params.transactionRef
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, '')
      .slice(0, 35);
    if (cleanRef) query.set('tr', cleanRef);
  }
  return `upi://pay?${query.toString().replace(/\+/g, '%20')}`;
}

export interface UpiAppDeepLinks {
  all: string;
  gpay: string;
  paytm: string;
  bhim: string;
}

export function buildUpiAppDeepLinks(upiUri: string): UpiAppDeepLinks | null {
  const trimmed = (upiUri || '').trim();
  if (!trimmed.startsWith('upi://pay?')) {
    return null;
  }
  const query = trimmed.slice('upi://pay?'.length);
  if (!query) {
    return null;
  }
  return {
    all: `upi://pay?${query}`,
    gpay: `tez://upi/pay?${query}`,
    paytm: `paytmmp://pay?${query}`,
    bhim: `upi://pay?${query}`,
  };
}

export function resolveBrandAutoDepartment(
  products: Product[],
  brandName: string,
  preferredCategory?: CategoryId
): CategoryId {
  const normalized = (brandName || '').trim().toLowerCase();
  if (!normalized || normalized === 'all') {
    return preferredCategory ?? 'all';
  }
  const brandDepts = Array.from(
    new Set(
      products
        .filter((p) => p.brand.toLowerCase() === normalized)
        .map((p) => p.category)
    )
  );
  if (
    preferredCategory &&
    preferredCategory !== 'all' &&
    brandDepts.includes(preferredCategory)
  ) {
    return preferredCategory;
  }
  if (brandDepts.length === 1) {
    return brandDepts[0];
  }
  return 'all';
}

export const BRAND_INDEX_KEYS = [
  '#',
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
] as const;

export function getBrandIndexKey(brandName: string): string {
  const trimmed = (brandName || '').trim();
  if (!trimmed) return '#';
  const normalized = trimmed.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const first = normalized.charAt(0).toUpperCase();
  if (first >= 'A' && first <= 'Z') {
    return first;
  }
  if (first >= '0' && first <= '9') {
    return '#';
  }
  return first || '#';
}

export interface AlphabeticalBrandGroup {
  key: string;
  brands: BrandInfo[];
}

export function groupBrandsAlphabetically(brands: BrandInfo[]): AlphabeticalBrandGroup[] {
  const sorted = [...brands].sort((a, b) =>
    a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true })
  );
  const buckets = new Map<string, BrandInfo[]>();
  for (const brand of sorted) {
    const key = getBrandIndexKey(brand.name);
    const list = buckets.get(key);
    if (list) {
      list.push(brand);
    } else {
      buckets.set(key, [brand]);
    }
  }

  const orderedKeys: string[] = [];
  for (const k of Array.from(buckets.keys())) {
    if (k !== '#' && !(k >= 'A' && k <= 'Z')) {
      orderedKeys.push(k);
    }
  }
  orderedKeys.sort((a, b) => a.localeCompare(b, 'en'));
  if (buckets.has('#')) orderedKeys.push('#');
  for (const key of BRAND_INDEX_KEYS) {
    if (key !== '#' && buckets.has(key)) {
      orderedKeys.push(key);
    }
  }

  return orderedKeys.map((key) => ({
    key,
    brands: buckets.get(key) ?? [],
  }));
}

export function filterDirectoryBrands(
  brands: BrandInfo[],
  products: Product[],
  options: {
    department?: CategoryId;
    tier?: 'All' | BrandInfo['tier'];
    query?: string;
  }
): BrandInfo[] {
  const dept = options.department ?? 'all';
  const tier = options.tier ?? 'All';
  const q = (options.query ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  return brands.filter((b) => {
    if (tier !== 'All' && b.tier !== tier) return false;
    if (dept !== 'all') {
      const hasDeptProduct = products.some(
        (p) => p.category === dept && p.brand.toLowerCase() === b.name.toLowerCase()
      );
      if (!hasDeptProduct) return false;
    }
    if (q) {
      const hay = `${b.name} ${b.specialty} ${b.highlight}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export type CuratedEditTab = 'deals' | 'bestsellers' | 'luxury';

const CURATED_EXCLUDED_PRODUCT_IDS = new Set([
  'bf-21', // Uses an oat-chart infographic instead of a clean bottle packshot
  'bf-1586', // Uses retail imported stamp & text graphic sidebar
  'bf-1249', // Uses baked promotional copy overlay on product image
]);

const CURATED_NON_EDITORIAL_NAME_RE =
  /swatch|shade\s*card|color\s*chart|anti\s*orange|concentrate|cotton\s*buds|ear\s*protection|talcum|deostick|deodorant\s*stick|combo|twin\s*pack|2\s*piece|refill\s*pack|sachet|tester|vial|miniature/i;

const CURATED_CATEGORY_ORDER: Record<CuratedEditTab, Array<Exclude<CategoryId, 'all'>>> = {
  deals: ['hair', 'skin', 'appliances', 'fragrance', 'makeup', 'mom-baby', 'bath-body'],
  bestsellers: ['skin', 'hair', 'makeup', 'appliances', 'fragrance', 'mom-baby', 'bath-body'],
  luxury: ['fragrance', 'appliances', 'hair', 'skin', 'bath-body', 'makeup', 'mom-baby'],
};

const ICONIC_MUST_HAVE_BRANDS = new Set([
  'olaplex',
  'cerave',
  'the ordinary',
  'bioderma',
  'sally hansen',
  'tigi bed head',
  'alan truman',
  'ikonic professional',
  'cetaphil baby',
  'mothercare',
  'prada',
  'davidoff',
  'colorbar',
  'l\'oréal professionnel',
]);

const PRESTIGE_LUXURY_BRANDS = new Set([
  'hermes',
  'diptyque',
  'yves saint laurent',
  'giorgio armani',
  'versace',
  'prada',
  'chanel',
  'carolina herrera',
  'bvlgari',
  'burberry',
  'olaplex',
  'wella professionals',
  'ikonic professional',
  'alan truman',
]);

export function getCuratedRotationSeed(date: Date = new Date()): number {
  const utcDay = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000
  );
  return Math.abs(utcDay);
}

export function isPhotogenicCuratedCandidate(product: Product): boolean {
  if (!product.inStock) return false;
  if (CURATED_EXCLUDED_PRODUCT_IDS.has(product.id)) return false;
  const img = (product.imageUrl || '').trim();
  if (!img || (!/^https?:\/\//i.test(img) && !img.startsWith('/'))) return false;
  if (product.price < 350) return false;
  if (CURATED_NON_EDITORIAL_NAME_RE.test(product.name)) return false;
  return true;
}

export function selectCuratedEditProducts(
  products: Product[],
  tab: CuratedEditTab,
  options: {
    limit?: number;
    rotationOffset?: number;
    date?: Date;
  } = {}
): Product[] {
  const limit = Math.max(1, options.limit ?? 6);
  const seed = getCuratedRotationSeed(options.date) + Math.max(0, Math.floor(options.rotationOffset ?? 0));

  const photogenic = products.filter(isPhotogenicCuratedCandidate);

  const tabFiltered = photogenic.filter((p) => {
    const disc = getDiscountPercent(p.price, p.mrp);
    if (tab === 'deals') {
      return disc >= 15;
    }
    if (tab === 'bestsellers') {
      return p.tag === 'Bestseller' || p.tag === 'Salon Pro' || (p.rating >= 4.8 && p.reviewCount >= 120);
    }
    return p.tag === 'Luxury' || p.price >= 3000;
  });

  const scoreProduct = (p: Product): number => {
    const disc = getDiscountPercent(p.price, p.mrp);
    const brandLower = p.brand.toLowerCase();
    const popularity = p.rating * 10 + Math.log10(p.reviewCount + 10) * 8;
    if (tab === 'deals') {
      return (
        disc * 1.6 +
        popularity +
        (ICONIC_MUST_HAVE_BRANDS.has(brandLower) ? 10 : 0) +
        (p.tag === 'Weekly Deal' ? 6 : 0)
      );
    }
    if (tab === 'bestsellers') {
      return (
        popularity +
        (p.tag === 'Bestseller' ? 14 : p.tag === 'Salon Pro' ? 9 : 0) +
        (ICONIC_MUST_HAVE_BRANDS.has(brandLower) ? 16 : 0)
      );
    }
    const pricePrestige = Math.min(24, Math.floor(p.price / 550));
    return (
      popularity +
      pricePrestige +
      (p.tag === 'Luxury' ? 18 : 0) +
      (PRESTIGE_LUXURY_BRANDS.has(brandLower) ? 20 : 0)
    );
  };

  // Group highest-scoring unique-brand items per category so each category rotates across top picks
  const categoryOrder = CURATED_CATEGORY_ORDER[tab];
  const byCategory = new Map<Exclude<CategoryId, 'all'>, Product[]>();
  for (const cat of categoryOrder) {
    const catPool = tabFiltered
      .filter((p) => p.category === cat)
      .sort((a, b) => scoreProduct(b) - scoreProduct(a) || a.id.localeCompare(b.id));

    const uniqueBrandTop: Product[] = [];
    const seenCatBrands = new Set<string>();
    for (const item of catPool) {
      const bKey = item.brand.toLowerCase();
      if (!seenCatBrands.has(bKey)) {
        seenCatBrands.add(bKey);
        uniqueBrandTop.push(item);
      }
      if (uniqueBrandTop.length >= 6) break;
    }
    if (uniqueBrandTop.length > 0) {
      byCategory.set(cat, uniqueBrandTop);
    }
  }

  const picked: Product[] = [];
  const pickedIds = new Set<string>();
  const pickedBrands = new Set<string>();

  const tryPickFromList = (list: Product[], startIdx: number): boolean => {
    for (let step = 0; step < list.length; step++) {
      const candidate = list[(startIdx + step) % list.length];
      const bKey = candidate.brand.toLowerCase();
      if (!pickedIds.has(candidate.id) && !pickedBrands.has(bKey)) {
        picked.push(candidate);
        pickedIds.add(candidate.id);
        pickedBrands.add(bKey);
        return true;
      }
    }
    return false;
  };

  // Pass 1: Pick 1 hero item per department following priority order & daily/user rotation
  for (let i = 0; i < categoryOrder.length && picked.length < limit; i++) {
    const cat = categoryOrder[i];
    const list = byCategory.get(cat);
    if (!list || list.length === 0) continue;
    tryPickFromList(list, (seed + i) % list.length);
  }

  // Pass 2: If fewer than `limit` categories had eligible items, top up with top-scored remaining distinct-brand items
  if (picked.length < limit) {
    const remainingPool = [...tabFiltered]
      .sort((a, b) => scoreProduct(b) - scoreProduct(a) || a.id.localeCompare(b.id));
    if (remainingPool.length > 0) {
      const topSlice = remainingPool.slice(0, Math.min(remainingPool.length, 36));
      for (let round = 0; round < topSlice.length && picked.length < limit; round++) {
        const candidate = topSlice[(seed + round) % topSlice.length];
        const bKey = candidate.brand.toLowerCase();
        if (!pickedIds.has(candidate.id) && !pickedBrands.has(bKey)) {
          picked.push(candidate);
          pickedIds.add(candidate.id);
          pickedBrands.add(bKey);
        }
      }
    }
  }

  return picked.slice(0, limit);
}

export const DEFAULT_WORKERS_ORDER_NOTIFY_URL =
  'https://kcross-india-store.kcross-net.workers.dev/api/orders/notify';

export const DEFAULT_LINKED_ORDER_NOTIFY_URL =
  'https://ais-dev-m74s7pmzbjtzijkkao2zb3-175090436975.asia-east1.run.app/api/orders/notify';

export const DEFAULT_LINKED_ORDER_NOTIFY_URLS = [
  DEFAULT_WORKERS_ORDER_NOTIFY_URL,
  DEFAULT_LINKED_ORDER_NOTIFY_URL,
] as const;

const CLOUD_RUN_AI_STUDIO_ORIGIN_RE =
  /^https:\/\/ais-(?:dev|pre)-[a-z0-9-]+-\d+\.[a-z0-9-]+\.run\.app$/i;

export function isSafeHttpsWebhookUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '::' ||
      host === '::1' ||
      host === 'metadata.google.internal' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^0\./.test(host) ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(host) ||
      /^::ffff:/i.test(host) ||
      /^f[cd][0-9a-f]{2}:/i.test(host) ||
      /^fe[89ab][0-9a-f]:/i.test(host) ||
      /^\d+$/.test(host) ||
      /^0x[0-9a-f]+$/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function collectOrderNotifyTargets(envWebhookUrl?: string): string[] {
  const seen = new Set<string>();
  const targets: string[] = [];

  const addCandidate = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || !isSafeHttpsWebhookUrl(trimmed)) return;
    try {
      const normalized = new URL(trimmed).toString();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        targets.push(normalized);
      }
    } catch {
      // Ignore invalid URL
    }
  };

  for (const url of DEFAULT_LINKED_ORDER_NOTIFY_URLS) {
    addCandidate(url);
  }
  if (envWebhookUrl && envWebhookUrl.trim()) {
    for (const part of envWebhookUrl.split(',')) {
      addCandidate(part);
    }
  }
  return targets;
}

export function isTrustedNotificationOrigin(origin: string, appUrl?: string): boolean {
  const trimmed = (origin || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    const normalized = parsed.origin;
    if (
      normalized === 'http://localhost:3000' ||
      normalized === 'https://localhost:3000' ||
      normalized === 'https://kcrossindia.store' ||
      normalized === 'https://www.kcrossindia.store' ||
      normalized === 'https://kcross-india-store.kcross-net.workers.dev' ||
      normalized === 'https://shopifying-commerce-backend.kcross-net.workers.dev'
    ) {
      return true;
    }
    if (CLOUD_RUN_AI_STUDIO_ORIGIN_RE.test(normalized)) {
      return true;
    }
    if (appUrl && appUrl.trim()) {
      try {
        if (new URL(appUrl.trim()).origin === normalized) {
          return true;
        }
      } catch {
        // Ignore malformed APP_URL
      }
    }
    return false;
  } catch {
    return false;
  }
}

export interface RemoteOrderNotifyPayload {
  notificationId: string;
  orderNumber: string;
  stage: OrderTimelineStage;
  status: OrderRecord['status'];
  recipientEmail: string;
  customerName: string;
  total: number;
  paymentMethod: OrderRecord['paymentMethod'];
  itemsSummary: string;
  estimatedDelivery: string;
  subject: string;
  previewText: string;
  text: string;
  sentAt: string;
}

export function buildRemoteOrderNotifyBody(params: {
  order: OrderRecord;
  notificationId: string;
  sentAt?: string;
  targetStatus?: OrderRecord['status'];
}): RemoteOrderNotifyPayload {
  const status = params.targetStatus ?? params.order.status;
  const payload = buildOrderStatusEmailPayload(params.order, status);
  const formattedTotal = formatINR(payload.total);
  return {
    notificationId: params.notificationId,
    orderNumber: payload.orderNumber,
    stage: payload.stage,
    status: payload.status,
    recipientEmail: payload.recipientEmail,
    customerName: payload.customerName,
    total: payload.total,
    paymentMethod: payload.paymentMethod,
    itemsSummary: payload.itemsSummary,
    estimatedDelivery: payload.estimatedDelivery,
    subject: payload.subject,
    previewText: payload.previewText,
    text: `Hi ${payload.customerName},\n\nOrder ${payload.orderNumber} (${formattedTotal} via ${payload.paymentMethod}) status: ${payload.stage}.\nItems: ${payload.itemsSummary}\nEstimated Delivery: ${payload.estimatedDelivery}\n`,
    sentAt: params.sentAt ?? new Date().toISOString(),
  };
}

export interface SanitizedStoreConnection {
  storeName: string;
  tagline: string;
  domain: string;
  backupBackendUrl: string;
  currency: 'INR';
  apiKeyConfigured: boolean;
  webhookUrl: string;
  webhookEnabled: boolean;
  autoSyncStorefront: boolean;
  lastSyncAt: string;
  syncStatus: 'connected' | 'disconnected';
}

export interface StoreWebhookLogEntry {
  id: string;
  event: string;
  payloadSummary: string;
  status: 'delivered' | 'queued' | 'failed';
  statusCode: number;
  createdAt: string;
}

export interface SanitizedStoreSyncBackup {
  counts: {
    products: number;
    priceLogs: number;
    inventoryMovements: number;
    customers: number;
    orders: number;
  };
  connection: SanitizedStoreConnection;
  webhookLogs: StoreWebhookLogEntry[];
}

export function sanitizeStoreSyncBackup(raw: unknown): SanitizedStoreSyncBackup | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const conn =
    obj.connection && typeof obj.connection === 'object' && !Array.isArray(obj.connection)
      ? (obj.connection as Record<string, unknown>)
      : null;

  if (!conn) {
    return null;
  }

  const rawDomain = typeof conn.domain === 'string' ? conn.domain.trim() : '';
  const safeDomain =
    rawDomain && isSafeHttpsWebhookUrl(rawDomain)
      ? new URL(rawDomain).origin
      : 'https://kcross-india-store.kcross-net.workers.dev';

  const rawBackupBackend =
    typeof conn.backupBackendUrl === 'string' ? conn.backupBackendUrl.trim() : '';
  const safeBackupBackend =
    rawBackupBackend && isSafeHttpsWebhookUrl(rawBackupBackend)
      ? new URL(rawBackupBackend).toString()
      : '';

  const rawWebhook = typeof conn.webhookUrl === 'string' ? conn.webhookUrl.trim() : '';
  const safeWebhook =
    rawWebhook && isSafeHttpsWebhookUrl(rawWebhook)
      ? new URL(rawWebhook).toString()
      : DEFAULT_WORKERS_ORDER_NOTIFY_URL;

  const storeName =
    typeof conn.storeName === 'string' && conn.storeName.trim()
      ? conn.storeName.trim().slice(0, 80)
      : 'kcross india store';
  const tagline =
    typeof conn.tagline === 'string' && conn.tagline.trim()
      ? conn.tagline.trim().slice(0, 120)
      : 'India Beauty Commerce';

  const rawApiKey = typeof conn.apiKey === 'string' ? conn.apiKey.trim() : '';
  const lastSyncAt =
    typeof conn.lastSyncAt === 'string' && !Number.isNaN(Date.parse(conn.lastSyncAt))
      ? new Date(conn.lastSyncAt).toISOString()
      : new Date().toISOString();

  const rawLogs = Array.isArray(obj.webhookLogs) ? obj.webhookLogs : [];
  const webhookLogs: StoreWebhookLogEntry[] = rawLogs
    .slice(0, 50)
    .map((entry, idx): StoreWebhookLogEntry | null => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
      const item = entry as Record<string, unknown>;
      const id =
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 64)
          : `wh_log_${idx}`;
      const event =
        typeof item.event === 'string' && item.event.trim()
          ? item.event.trim().slice(0, 64)
          : 'sync.event';
      const payloadSummary =
        typeof item.payloadSummary === 'string'
          ? item.payloadSummary.trim().slice(0, 240)
          : '';
      const rawStatus = typeof item.status === 'string' ? item.status.trim() : 'delivered';
      const status: StoreWebhookLogEntry['status'] =
        rawStatus === 'failed' ? 'failed' : rawStatus === 'queued' ? 'queued' : 'delivered';
      const statusCode =
        typeof item.statusCode === 'number' && Number.isFinite(item.statusCode)
          ? Math.min(599, Math.max(100, Math.round(item.statusCode)))
          : 200;
      const createdAt =
        typeof item.createdAt === 'string' && !Number.isNaN(Date.parse(item.createdAt))
          ? new Date(item.createdAt).toISOString()
          : lastSyncAt;
      return { id, event, payloadSummary, status, statusCode, createdAt };
    })
    .filter((entry): entry is StoreWebhookLogEntry => entry !== null);

  return {
    counts: {
      products: Array.isArray(obj.products) ? obj.products.length : 0,
      priceLogs: Array.isArray(obj.priceLogs) ? obj.priceLogs.length : 0,
      inventoryMovements: Array.isArray(obj.inventoryMovements)
        ? obj.inventoryMovements.length
        : 0,
      customers: Array.isArray(obj.customers) ? obj.customers.length : 0,
      orders: Array.isArray(obj.orders) ? obj.orders.length : 0,
    },
    connection: {
      storeName,
      tagline,
      domain: safeDomain,
      backupBackendUrl: safeBackupBackend,
      currency: 'INR',
      apiKeyConfigured: rawApiKey.length > 0,
      webhookUrl: safeWebhook,
      webhookEnabled: conn.webhookEnabled !== false,
      autoSyncStorefront: conn.autoSyncStorefront !== false,
      lastSyncAt,
      syncStatus: conn.syncStatus === 'disconnected' ? 'disconnected' : 'connected',
    },
    webhookLogs,
  };
}

export const DEFAULT_COMMERCE_BACKEND_ORDERS_URL =
  'https://shopifying-commerce-backend.kcross-net.workers.dev/api/orders';

export function normalizeCommerceBackendOrdersUrl(rawUrl?: string): string | null {
  const candidate = (rawUrl || '').trim() || DEFAULT_COMMERCE_BACKEND_ORDERS_URL;
  if (!isSafeHttpsWebhookUrl(candidate)) return null;
  try {
    const parsed = new URL(candidate);
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/api/orders';
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface CommerceBackendOrderPayload {
  user_id: string;
  orderNumber: string;
  items: Array<{
    productId: string;
    sku: string;
    brand: string;
    name: string;
    variantLabel: string;
    quantity: number;
    price: number;
  }>;
  total: number;
  subtotal: number;
  couponDiscount: number;
  shippingFee: number;
  currency: 'INR';
  status: 'new';
  paymentMethod: OrderRecord['paymentMethod'];
  paymentRef?: string;
  customerName: string;
  email: string;
  shippingAddress: {
    address: string;
    city: string;
    pinCode: string;
  };
  placedAt: string;
}

export function buildCommerceBackendOrderPayload(
  order: OrderRecord,
  customerId?: string | null
): CommerceBackendOrderPayload {
  const userId = (customerId || order.uid || order.email || 'guest').trim().slice(0, 128);
  return {
    user_id: userId,
    orderNumber: order.orderNumber,
    items: order.items.map((item) => ({
      productId: item.productId,
      sku: item.productId,
      brand: item.brand,
      name: item.name,
      variantLabel: item.variantLabel,
      quantity: item.quantity,
      price: item.price,
    })),
    total: order.total,
    subtotal: order.subtotal,
    couponDiscount: order.couponDiscount,
    shippingFee: order.shippingFee,
    currency: 'INR',
    status: 'new',
    paymentMethod: order.paymentMethod,
    ...(order.paymentRef ? { paymentRef: order.paymentRef } : {}),
    customerName: order.customerName.trim() || 'Customer',
    email: order.email.trim(),
    shippingAddress: {
      address: order.address.trim(),
      city: order.city.trim(),
      pinCode: order.pinCode.trim(),
    },
    placedAt: order.placedAt,
  };
}

export interface GeminiProductContextInput {
  brand?: string;
  name?: string;
  category?: string;
  subCategory?: string;
  keyIngredients?: string[];
  howToUse?: string;
}

export const GEMINI_ACTIVE_TEXT_MODEL = 'gemini-4-hydrogen' as const;

export function extractGeminiPromptText(rawBody: unknown): string {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) return '';
  const body = rawBody as Record<string, unknown>;
  if (typeof body.prompt === 'string' && body.prompt.trim()) {
    return body.prompt.trim().slice(0, 2000);
  }
  if (Array.isArray(body.contents)) {
    const collected: string[] = [];
    for (const item of body.contents.slice(0, 6)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const parts = (item as { parts?: unknown }).parts;
      if (!Array.isArray(parts)) continue;
      for (const part of parts.slice(0, 6)) {
        if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
          const text = ((part as { text: string }).text || '').trim();
          if (text) collected.push(text);
        }
      }
    }
    return collected.join('\n').trim().slice(0, 2000);
  }
  return '';
}

export function buildBeautyAdvisorPrompt(
  question: string,
  context?: GeminiProductContextInput | null
): { prompt: string; systemInstruction: string } {
  const cleanQuestion = (question || '').trim().slice(0, 1200);
  const systemInstruction =
    'You are the kcross india store Beauty & Studio Advisor. Answer in 2 to 4 clear, helpful sentences in plain text without markdown asterisks or hype. Focus on skin, hair, makeup, or fragrance compatibility, layering order, and patch-testing guidance when relevant.';

  if (!context || (!context.name && !context.brand)) {
    return {
      prompt: cleanQuestion,
      systemInstruction,
    };
  }

  const brand = (context.brand || '').trim().slice(0, 80);
  const name = (context.name || '').trim().slice(0, 160);
  const category = (context.subCategory || context.category || '').trim().slice(0, 80);
  const ingredients = Array.isArray(context.keyIngredients)
    ? context.keyIngredients
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .slice(0, 8)
        .join(', ')
    : '';
  const howToUse = (context.howToUse || '').trim().slice(0, 280);

  const lines = [
    `Product: ${[brand, name].filter(Boolean).join(' ')}`,
    ...(category ? [`Category: ${category}`] : []),
    ...(ingredients ? [`Key Ingredients: ${ingredients}`] : []),
    ...(howToUse ? [`Usage: ${howToUse}`] : []),
    `Customer Question: ${cleanQuestion}`,
  ];

  return {
    prompt: lines.join('\n'),
    systemInstruction,
  };
}

export function sanitizeConfiguredApiKey(rawKey?: string | null): string {
  const raw = (rawKey ?? '').trim();
  if (
    !raw ||
    raw === '0' ||
    raw === 'null' ||
    raw === 'undefined' ||
    raw === 'MY_GEMINI_API_KEY' ||
    /^YOUR_/i.test(raw) ||
    /^REPLACE_/i.test(raw) ||
    /^__AISTUDIO_/i.test(raw)
  ) {
    return '';
  }
  return raw;
}

export type CustomerOrderHistoryFilter = 'all' | 'active' | 'delivered';

export interface CustomerOrderSummary {
  totalOrders: number;
  activeOrders: number;
  deliveredOrders: number;
  totalSpent: number;
  latestOrder: OrderRecord | null;
}

function compareOrdersNewestFirst(a: OrderRecord, b: OrderRecord): number {
  const timeA = Date.parse(a.placedAt);
  const timeB = Date.parse(b.placedAt);
  if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeB !== timeA) {
    return timeB - timeA;
  }
  const cmp = (b.placedAt || '').localeCompare(a.placedAt || '');
  if (cmp !== 0) return cmp;
  return b.orderNumber.localeCompare(a.orderNumber);
}

function filterByAccountUid(orders: OrderRecord[], authUserUid?: string | null): OrderRecord[] {
  if (authUserUid === undefined) return orders;
  const cleanUid = (authUserUid ?? '').trim();
  if (!cleanUid) return [];
  return orders.filter((o) => o.uid === cleanUid);
}

export function getOrderTotalItemQuantity(order: OrderRecord): number {
  if (!Array.isArray(order.items) || order.items.length === 0) return 0;
  return order.items.reduce(
    (sum, item) => sum + Math.max(1, Math.round(Number(item.quantity) || 1)),
    0
  );
}

export function summarizeCustomerOrders(
  orders: OrderRecord[],
  authUserUid?: string | null
): CustomerOrderSummary {
  const scoped = [...filterByAccountUid(orders, authUserUid)].sort(compareOrdersNewestFirst);
  let activeOrders = 0;
  let deliveredOrders = 0;
  let totalSpent = 0;

  for (const ord of scoped) {
    if (ord.status === 'Delivered') {
      deliveredOrders += 1;
    } else {
      activeOrders += 1;
    }
    const amt = Number(ord.total);
    if (Number.isFinite(amt) && amt > 0) {
      totalSpent += amt;
    }
  }

  return {
    totalOrders: scoped.length,
    activeOrders,
    deliveredOrders,
    totalSpent,
    latestOrder: scoped[0] ?? null,
  };
}

export function filterCustomerOrderHistory(
  orders: OrderRecord[],
  options: {
    filter?: CustomerOrderHistoryFilter;
    query?: string;
    authUserUid?: string | null;
    catalog?: Product[];
  } = {}
): OrderRecord[] {
  const scoped = [...filterByAccountUid(orders, options.authUserUid)].sort(compareOrdersNewestFirst);
  const filter = options.filter ?? 'all';
  const query = (options.query ?? '').trim().toLowerCase();
  const catalog = options.catalog ?? [];

  return scoped.filter((ord) => {
    if (filter === 'active' && ord.status === 'Delivered') return false;
    if (filter === 'delivered' && ord.status !== 'Delivered') return false;
    if (!query) return true;

    const resolvedItems =
      catalog.length > 0 ? resolveOrderItemsWithCatalog(ord.items, catalog) : ord.items;
    const itemText = resolvedItems
      .map((it) => `${it.brand} ${it.name} ${it.variantLabel}`)
      .join(' ');
    const stageLabel = getOrderStageLabel(ord.status);
    const haystack = [
      ord.orderNumber,
      ord.customerName,
      ord.city,
      ord.pinCode,
      ord.paymentMethod,
      ord.paymentLabel ?? '',
      ord.paymentRef ?? '',
      ord.status,
      stageLabel,
      itemText,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  });
}

export function buildReorderItems(order: OrderRecord, catalog: Product[]): CartItem[] {
  const resolved = resolveOrderItemsWithCatalog(order.items, catalog);
  const nextItems: CartItem[] = [];

  for (const item of resolved) {
    if (item.isGiftCard || item.productId === 'cloud-summary') continue;
    const matchedProduct = catalog.find(
      (p) =>
        p.id === item.productId ||
        (p.brand.toLowerCase() === item.brand.toLowerCase() &&
          p.name.toLowerCase() === item.name.toLowerCase())
    );
    if (!matchedProduct || !matchedProduct.inStock) continue;

    const matchedVariant =
      matchedProduct.variants.find(
        (v) => v.label.toLowerCase() === item.variantLabel.toLowerCase()
      ) ?? matchedProduct.variants[0];
    const variantLabel = matchedVariant?.label ?? item.variantLabel;

    nextItems.push({
      key: `${matchedProduct.id}::${variantLabel}`,
      productId: matchedProduct.id,
      brand: matchedProduct.brand,
      name: matchedProduct.name,
      variantLabel,
      price: matchedVariant?.price ?? matchedProduct.price,
      mrp: matchedVariant?.mrp ?? matchedProduct.mrp,
      quantity: Math.max(1, Math.min(10, Math.round(Number(item.quantity) || 1))),
      visualForm: matchedProduct.visualForm,
      imageUrl: matchedProduct.imageUrl,
      surfaceTone: matchedProduct.surfaceTone,
      accentTone: matchedProduct.accentTone,
    });
  }

  return nextItems;
}

export function buildProductPath(slug: string): string {
  const clean = slug.trim();
  if (!clean) return '/';
  return `/products/${encodeURIComponent(clean)}`;
}

export function resolveProductFromPathname(catalog: Product[], pathname: string): Product | null {
  if (!pathname) return null;
  const match = /^\/products\/([^/?#]+)\/?$/.exec(pathname.trim());
  if (!match) return null;
  let decodedSlug = '';
  try {
    decodedSlug = decodeURIComponent(match[1]).trim().toLowerCase();
  } catch {
    return null;
  }
  if (!decodedSlug) return null;
  return catalog.find((p) => p.slug.toLowerCase() === decodedSlug) ?? null;
}

export type StaticPageView = Extract<
  ActiveView,
  'stores' | 'our-story' | 'ingredients' | 'gift-cards'
>;

export const STATIC_PAGE_PATHS: Record<StaticPageView, string> = {
  stores: '/find-a-studio-store',
  'our-story': '/our-story',
  ingredients: '/ingredient-standards',
  'gift-cards': '/gift-cards',
};

const PATH_TO_STATIC_VIEW = new Map<string, StaticPageView>(
  (Object.entries(STATIC_PAGE_PATHS) as Array<[StaticPageView, string]>).map(([view, path]) => [
    path.toLowerCase(),
    view,
  ])
);

export function buildPagePath(view: ActiveView): string {
  if (view in STATIC_PAGE_PATHS) {
    return STATIC_PAGE_PATHS[view as StaticPageView];
  }
  return '/';
}

export function resolveViewFromPathname(pathname: string): StaticPageView | null {
  if (!pathname) return null;
  const clean = pathname.trim().split(/[?#]/)[0].toLowerCase().replace(/\/+$/, '');
  if (!clean) return null;
  return PATH_TO_STATIC_VIEW.get(clean) ?? null;
}

export interface PincodeDeliveryEstimate {
  valid: boolean;
  message: string;
  etaLabel?: string;
  codAvailable?: boolean;
}

const METRO_PINCODE_PREFIXES = new Set([
  '110', '122', '201', // Delhi NCR
  '400', '401', '411', // Mumbai & Pune
  '560', // Bengaluru
  '500', // Hyderabad
  '600', // Chennai
  '700', // Kolkata
  '380', // Ahmedabad
]);

export function estimateDeliveryForPincode(rawPincode: string): PincodeDeliveryEstimate {
  const pin = rawPincode.replace(/\s+/g, '');
  if (!/^[1-9][0-9]{5}$/.test(pin)) {
    return {
      valid: false,
      message: 'Enter a valid 6-digit Indian pincode.',
    };
  }
  const prefix = pin.slice(0, 3);
  const isMetro = METRO_PINCODE_PREFIXES.has(prefix);
  const etaLabel = isMetro ? 'Estimated delivery in 2–4 working days' : 'Estimated delivery in 4–7 working days';
  return {
    valid: true,
    etaLabel,
    codAvailable: true,
    message: `Delivery available to ${pin}. ${etaLabel}. Cash on Delivery eligible.`,
  };
}

export function buildRelatedProducts(
  catalog: Product[],
  currentProduct: Product,
  limit = 12
): { items: Product[]; sameBrandOnly: boolean } {
  const brandLower = currentProduct.brand.toLowerCase();
  const sameBrand = catalog.filter(
    (p) => p.id !== currentProduct.id && p.inStock && p.brand.toLowerCase() === brandLower
  );
  if (sameBrand.length >= Math.min(5, limit)) {
    return { items: sameBrand.slice(0, limit), sameBrandOnly: true };
  }
  const seen = new Set<string>([currentProduct.id, ...sameBrand.map((p) => p.id)]);
  const sameCategory = catalog.filter(
    (p) => !seen.has(p.id) && p.inStock && p.category === currentProduct.category
  );
  return {
    items: [...sameBrand, ...sameCategory].slice(0, limit),
    sameBrandOnly: sameCategory.length === 0,
  };
}
