import { sanitizeMerchantUpiName } from './storeLogic.ts';

export const GOOGLE_PAY_TEZ_METHOD = 'https://tez.google.com/pay' as const;
export const CAN_MAKE_PAYMENT_CACHE_KEY = 'canMakePaymentCache' as const;
export const GOOGLE_PAY_PAYMENT_TIMEOUT_MS = 20 * 60 * 1000;

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const VPA_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/;

export interface GooglePayTezMethodData {
  pa: string;
  pn: string;
  tr: string;
  url: string;
  mc: string;
  tn: string;
  gstBrkUp: string;
  invoiceNo: string;
  invoiceDate: string;
  gstIn?: string;
}

export interface GooglePaySupportedInstrument {
  supportedMethods: [typeof GOOGLE_PAY_TEZ_METHOD];
  data: GooglePayTezMethodData;
}

export interface GooglePayGstBreakup {
  gstRatePercent: number;
  taxableValue: number;
  gst: number;
  cgst: number;
  sgst: number;
  formatted: string;
}

export interface GooglePayOrderDetailsInput {
  totalAmountInRupees: number;
  subtotalInRupees?: number;
  couponDiscountInRupees?: number;
  couponCode?: string | null;
  shippingFeeInRupees?: number;
  itemCount?: number;
}

export interface GooglePayPaymentDetailsInit {
  total: {
    label: string;
    amount: {
      currency: 'INR';
      value: string;
    };
  };
  displayItems: Array<{
    label: string;
    amount: {
      currency: 'INR';
      value: string;
    };
  }>;
}

export interface PaymentAddressLike {
  country?: string;
  addressLine?: string[];
  region?: string;
  city?: string;
  dependentLocality?: string;
  postalCode?: string;
  sortingCode?: string;
  languageCode?: string;
  organization?: string;
  recipient?: string;
  phone?: string;
  toJSON?: () => Record<string, unknown>;
}

export interface PaymentResponseLike {
  requestId?: string;
  methodName: string;
  details?: unknown;
  shippingAddress?: PaymentAddressLike | null;
  shippingOption?: string | null;
  payerName?: string | null;
  payerEmail?: string | null;
  payerPhone?: string | null;
  complete: (result?: 'success' | 'fail' | 'unknown') => Promise<void>;
  toJSON?: () => Record<string, unknown>;
}

export interface PaymentRequestLike {
  canMakePayment?: () => Promise<boolean>;
  show: () => Promise<PaymentResponseLike>;
  abort: () => Promise<void>;
}

export type PaymentRequestConstructorLike = new (
  methodData: PaymentMethodData[],
  details: PaymentDetailsInit
) => PaymentRequestLike;

export interface SessionStorageLike {
  getItem?: (key: string) => string | null;
  setItem?: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
  [key: string]: unknown;
}

export function formatIstInvoiceDate(date: Date = new Date()): string {
  const istOffsetMs = 330 * 60 * 1000;
  const shifted = new Date(date.getTime() + istOffsetMs);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mi = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ss = String(shifted.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}+05:30`;
}

export function buildGooglePayGstBreakup(
  amountInRupees: number,
  gstRatePercent = 18
): GooglePayGstBreakup {
  const safeTotal = Number.isFinite(amountInRupees) && amountInRupees > 0 ? amountInRupees : 0;
  const safeRate =
    Number.isFinite(gstRatePercent) && gstRatePercent >= 0 && gstRatePercent <= 28
      ? gstRatePercent
      : 18;

  const taxableValue =
    safeRate === 0
      ? Number(safeTotal.toFixed(2))
      : Number((safeTotal / (1 + safeRate / 100)).toFixed(2));
  const gst = Number(Math.max(0, safeTotal - taxableValue).toFixed(2));
  const cgst = Number((gst / 2).toFixed(2));
  const sgst = Number((gst - cgst).toFixed(2));

  return {
    gstRatePercent: safeRate,
    taxableValue,
    gst,
    cgst,
    sgst,
    formatted: `GST:${gst.toFixed(2)}|CGST:${cgst.toFixed(2)}|SGST:${sgst.toFixed(2)}`,
  };
}

export function sanitizeGooglePayTransactionRef(rawRef: string, fallback = 'KCROSS1001'): string {
  const clean = (rawRef || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 35);
  return clean.length >= 4 ? clean : fallback;
}

export function sanitizeMerchantCategoryCode(rawMcc?: string, fallback = '5977'): string {
  const digits = (rawMcc || '').replace(/\D/g, '').slice(0, 4);
  return /^\d{4}$/.test(digits) ? digits : fallback;
}

export function sanitizeGstin(rawGstin?: string): string | undefined {
  const clean = (rawGstin || '').trim().toUpperCase();
  if (!clean) return undefined;
  return GSTIN_RE.test(clean) ? clean : undefined;
}

export function sanitizeOrderReferenceUrl(rawUrl?: string, fallbackOrigin = 'https://kcrossindia.store'): string {
  const candidate = (rawUrl || '').trim();
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      // Fall through to default
    }
  }
  return fallbackOrigin;
}

export function buildGooglePayInstruments(params: {
  payeeVpa: string;
  payeeName: string;
  transactionRef: string;
  orderUrl?: string;
  mcc?: string;
  transactionNote?: string;
  amountInRupees: number;
  invoiceNo?: string;
  invoiceDate?: string | Date;
  gstIn?: string;
  gstRatePercent?: number;
}): GooglePaySupportedInstrument[] {
  const pa = (params.payeeVpa || '').trim();
  if (!VPA_RE.test(pa)) {
    throw new Error('Valid merchant UPI VPA is required for Google Pay.');
  }

  const pn = sanitizeMerchantUpiName(params.payeeName, 'kcross india store');
  const tr = sanitizeGooglePayTransactionRef(params.transactionRef);
  const url = sanitizeOrderReferenceUrl(params.orderUrl, `https://kcrossindia.store/track-order/${encodeURIComponent(tr)}`);
  const mc = sanitizeMerchantCategoryCode(params.mcc, '5977');
  const tn = (params.transactionNote || `Purchase in ${pn}`).trim().slice(0, 80);
  const gstBreakup = buildGooglePayGstBreakup(params.amountInRupees, params.gstRatePercent ?? 18);
  const invoiceNo =
    (params.invoiceNo || `INV-${tr}`)
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, '')
      .slice(0, 32) || `INV-${tr}`;
  const invoiceDate =
    typeof params.invoiceDate === 'string' && params.invoiceDate.trim()
      ? params.invoiceDate.trim()
      : formatIstInvoiceDate(params.invoiceDate instanceof Date ? params.invoiceDate : new Date());
  const cleanGstin = sanitizeGstin(params.gstIn);

  return [
    {
      supportedMethods: [GOOGLE_PAY_TEZ_METHOD],
      data: {
        pa,
        pn,
        tr,
        url,
        mc,
        tn,
        gstBrkUp: gstBreakup.formatted,
        invoiceNo,
        invoiceDate,
        ...(cleanGstin ? { gstIn: cleanGstin } : {}),
      },
    },
  ];
}

export function buildGooglePayOrderDetails(
  input: GooglePayOrderDetailsInput
): GooglePayPaymentDetailsInit {
  const totalValue = Number(input.totalAmountInRupees);
  if (!Number.isFinite(totalValue) || totalValue < 1) {
    throw new Error('Order amount must be at least ₹1 for Google Pay.');
  }

  const displayItems: GooglePayPaymentDetailsInit['displayItems'] = [];
  const subtotal =
    typeof input.subtotalInRupees === 'number' && Number.isFinite(input.subtotalInRupees) && input.subtotalInRupees > 0
      ? input.subtotalInRupees
      : totalValue;

  const itemSuffix =
    typeof input.itemCount === 'number' && input.itemCount > 0
      ? ` (${input.itemCount} ${input.itemCount === 1 ? 'item' : 'items'})`
      : '';

  if (
    typeof input.subtotalInRupees === 'number' &&
    Math.abs(subtotal - totalValue) > 0.009
  ) {
    displayItems.push({
      label: `Original Amount${itemSuffix}`,
      amount: { currency: 'INR', value: subtotal.toFixed(2) },
    });
    if (
      typeof input.couponDiscountInRupees === 'number' &&
      Number.isFinite(input.couponDiscountInRupees) &&
      input.couponDiscountInRupees > 0
    ) {
      displayItems.push({
        label: input.couponCode ? `Discount (${input.couponCode})` : 'Promo Discount',
        amount: { currency: 'INR', value: (-Math.abs(input.couponDiscountInRupees)).toFixed(2) },
      });
    }
    if (
      typeof input.shippingFeeInRupees === 'number' &&
      Number.isFinite(input.shippingFeeInRupees) &&
      input.shippingFeeInRupees > 0
    ) {
      displayItems.push({
        label: 'Shipping',
        amount: { currency: 'INR', value: input.shippingFeeInRupees.toFixed(2) },
      });
    }
  } else {
    displayItems.push({
      label: `Original Amount${itemSuffix}`,
      amount: { currency: 'INR', value: totalValue.toFixed(2) },
    });
  }

  return {
    total: {
      label: 'Total',
      amount: {
        currency: 'INR',
        value: totalValue.toFixed(2),
      },
    },
    displayItems,
  };
}

export function buildGooglePayDeeplink(params: {
  payeeVpa: string;
  payeeName: string;
  amountInRupees: number;
  transactionRef: string;
  transactionNote?: string;
}): string {
  const pa = (params.payeeVpa || '').trim();
  if (!VPA_RE.test(pa)) {
    throw new Error('Valid merchant UPI VPA is required for Google Pay deeplink.');
  }
  const amount = Number(params.amountInRupees);
  if (!Number.isFinite(amount) || amount < 1) {
    throw new Error('Google Pay deeplink requires an amount of at least ₹1.');
  }
  const pn = sanitizeMerchantUpiName(params.payeeName, 'kcross india store');
  const tr = sanitizeGooglePayTransactionRef(params.transactionRef);
  const query = new URLSearchParams({
    pa,
    pn,
    am: amount.toFixed(2),
    cu: 'INR',
    tr,
  });
  if (params.transactionNote?.trim()) {
    query.set('tn', params.transactionNote.trim().slice(0, 80));
  }
  return `gpay://upi/pay?${query.toString().replace(/\+/g, '%20')}`;
}

export function addressToJsonString(address?: PaymentAddressLike | null): string | null {
  if (!address) return null;
  if (typeof address.toJSON === 'function') {
    return JSON.stringify(address.toJSON());
  }
  return JSON.stringify({
    country: address.country ?? '',
    addressLine: Array.isArray(address.addressLine) ? address.addressLine : [],
    region: address.region ?? '',
    city: address.city ?? '',
    dependentLocality: address.dependentLocality ?? '',
    postalCode: address.postalCode ?? '',
    sortingCode: address.sortingCode ?? '',
    languageCode: address.languageCode ?? '',
    organization: address.organization ?? '',
    recipient: address.recipient ?? '',
    phone: address.phone ?? '',
  });
}

export function paymentResponseToJsonString(paymentResponse: PaymentResponseLike): string {
  if (!paymentResponse || typeof paymentResponse !== 'object') {
    return JSON.stringify({ methodName: GOOGLE_PAY_TEZ_METHOD, details: {} });
  }
  if (typeof paymentResponse.toJSON === 'function') {
    return JSON.stringify(paymentResponse.toJSON());
  }
  return JSON.stringify({
    requestId: paymentResponse.requestId ?? undefined,
    methodName: paymentResponse.methodName || GOOGLE_PAY_TEZ_METHOD,
    details: paymentResponse.details ?? {},
    shippingAddress: paymentResponse.shippingAddress
      ? JSON.parse(addressToJsonString(paymentResponse.shippingAddress) || 'null')
      : null,
    shippingOption: paymentResponse.shippingOption ?? null,
    payerName: paymentResponse.payerName ?? null,
    payerEmail: paymentResponse.payerEmail ?? null,
    payerPhone: paymentResponse.payerPhone ?? null,
  });
}

function readCachedCanMakePayment(storage?: SessionStorageLike | null): boolean | null {
  if (!storage) return null;
  try {
    if (typeof storage.getItem === 'function') {
      const stored = storage.getItem(CAN_MAKE_PAYMENT_CACHE_KEY);
      if (stored !== null) {
        const parsed = JSON.parse(stored);
        if (typeof parsed === 'boolean') return parsed;
      }
    } else if (Object.prototype.hasOwnProperty.call(storage, CAN_MAKE_PAYMENT_CACHE_KEY)) {
      const raw = storage[CAN_MAKE_PAYMENT_CACHE_KEY];
      if (typeof raw === 'string') {
        const parsed = JSON.parse(raw);
        if (typeof parsed === 'boolean') return parsed;
      } else if (typeof raw === 'boolean') {
        return raw;
      }
    }
  } catch {
    // Ignore storage access or parse errors
  }
  return null;
}

function writeCachedCanMakePayment(
  value: boolean,
  storage?: SessionStorageLike | null
): void {
  if (!storage) return;
  try {
    const serialized = JSON.stringify(Boolean(value));
    if (typeof storage.setItem === 'function') {
      storage.setItem(CAN_MAKE_PAYMENT_CACHE_KEY, serialized);
    } else {
      storage[CAN_MAKE_PAYMENT_CACHE_KEY] = serialized;
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export async function checkCanMakePayment(
  request: PaymentRequestLike,
  storage?: SessionStorageLike | null
): Promise<boolean> {
  const effectiveStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? (window.sessionStorage as unknown as SessionStorageLike)
        : null;

  const cached = readCachedCanMakePayment(effectiveStorage);
  if (cached !== null) {
    return cached;
  }

  let canMakePaymentPromise: Promise<boolean> = Promise.resolve(true);
  if (typeof request.canMakePayment === 'function') {
    canMakePaymentPromise = request.canMakePayment();
  }

  try {
    const result = Boolean(await canMakePaymentPromise);
    writeCachedCanMakePayment(result, effectiveStorage);
    return result;
  } catch {
    return false;
  }
}

export interface GooglePayProcessApiResponse {
  ok: boolean;
  status: 'success' | 'fail';
  message: string;
  transactionId?: string;
  tr?: string;
  invoiceNo?: string;
  processedAt?: string;
}

export async function completePayment(
  instrument: PaymentResponseLike,
  result: 'success' | 'fail',
  msg?: string
): Promise<void> {
  if (typeof instrument.complete === 'function') {
    await instrument.complete(result);
  }
  void msg;
}

export async function processResponse(
  instrument: PaymentResponseLike,
  options: {
    endpoint?: string;
    orderNumber: string;
    tr: string;
    invoiceNo: string;
    amountInRupees: number;
    fetchFn?: typeof fetch;
  }
): Promise<GooglePayProcessApiResponse> {
  const endpoint = options.endpoint || '/api/payments/gpay/process';
  const fetcher = options.fetchFn || fetch;
  const instrumentString = paymentResponseToJsonString(instrument);
  const parsedInstrument = JSON.parse(instrumentString) as Record<string, unknown>;

  const resp = await fetcher(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...parsedInstrument,
      orderNumber: options.orderNumber,
      tr: options.tr,
      invoiceNo: options.invoiceNo,
      amountInRupees: options.amountInRupees,
    }),
  });

  const buyResultJson = (await resp.json().catch(() => ({
    ok: false,
    status: 'fail',
    message: 'Unable to parse Google Pay server response.',
  }))) as Partial<GooglePayProcessApiResponse>;

  const status: 'success' | 'fail' =
    resp.ok && buyResultJson.ok && buyResultJson.status === 'success' ? 'success' : 'fail';
  const message =
    buyResultJson.message ||
    (status === 'success' ? 'Google Pay payment verified.' : 'Google Pay verification failed.');

  await completePayment(instrument, status, message);

  return {
    ok: status === 'success',
    status,
    message,
    transactionId: buyResultJson.transactionId,
    tr: buyResultJson.tr || options.tr,
    invoiceNo: buyResultJson.invoiceNo || options.invoiceNo,
    processedAt: buyResultJson.processedAt,
  };
}

export type GooglePayWebOutcome =
  | {
      outcome: 'success';
      transactionId: string;
      tr: string;
      invoiceNo: string;
      deeplinkUrl: string;
      message: string;
      instrumentJson: string;
    }
  | {
      outcome: 'unsupported' | 'not_ready' | 'not_supported' | 'cancelled' | 'error';
      deeplinkUrl: string;
      tr: string;
      invoiceNo: string;
      message: string;
    };

export async function launchGooglePayWebRequest(options: {
  orderNumber: string;
  payeeVpa: string;
  payeeName: string;
  amountInRupees: number;
  subtotalInRupees?: number;
  couponDiscountInRupees?: number;
  couponCode?: string | null;
  shippingFeeInRupees?: number;
  itemCount?: number;
  mcc?: string;
  gstIn?: string;
  gstRatePercent?: number;
  orderUrl?: string;
  transactionRef?: string;
  invoiceNo?: string;
  endpoint?: string;
  timeoutMs?: number;
  PaymentRequestCtor?: PaymentRequestConstructorLike | null;
  storage?: SessionStorageLike | null;
  fetchFn?: typeof fetch;
  onNotReady?: (deeplinkUrl: string) => void;
}): Promise<GooglePayWebOutcome> {
  const tr = sanitizeGooglePayTransactionRef(options.transactionRef || options.orderNumber);
  const invoiceNo =
    (options.invoiceNo || `INV-${tr}`)
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, '')
      .slice(0, 32) || `INV-${tr}`;

  const deeplinkUrl = buildGooglePayDeeplink({
    payeeVpa: options.payeeVpa,
    payeeName: options.payeeName,
    amountInRupees: options.amountInRupees,
    transactionRef: tr,
    transactionNote: `Order ${options.orderNumber}`,
  });

  const ResolvedCtor =
    options.PaymentRequestCtor !== undefined
      ? options.PaymentRequestCtor
      : typeof window !== 'undefined' && typeof window.PaymentRequest === 'function'
        ? (window.PaymentRequest as unknown as PaymentRequestConstructorLike)
        : null;

  if (!ResolvedCtor) {
    return {
      outcome: 'unsupported',
      deeplinkUrl,
      tr,
      invoiceNo,
      message:
        'Web Payments API is unavailable in this browser view. Use the Google Pay app link or scan the UPI QR code below to pay.',
    };
  }

  const supportedInstruments = buildGooglePayInstruments({
    payeeVpa: options.payeeVpa,
    payeeName: options.payeeName,
    transactionRef: tr,
    orderUrl: options.orderUrl,
    mcc: options.mcc,
    transactionNote: `Order ${options.orderNumber} · ${options.payeeName}`,
    amountInRupees: options.amountInRupees,
    invoiceNo,
    gstIn: options.gstIn,
    gstRatePercent: options.gstRatePercent ?? 18,
  });

  const details = buildGooglePayOrderDetails({
    totalAmountInRupees: options.amountInRupees,
    subtotalInRupees: options.subtotalInRupees,
    couponDiscountInRupees: options.couponDiscountInRupees,
    couponCode: options.couponCode,
    shippingFeeInRupees: options.shippingFeeInRupees,
    itemCount: options.itemCount,
  });

  let request: PaymentRequestLike | null = null;
  try {
    request = new ResolvedCtor(
      supportedInstruments as unknown as PaymentMethodData[],
      details as unknown as PaymentDetailsInit
    );
  } catch (err) {
    return {
      outcome: 'unsupported',
      deeplinkUrl,
      tr,
      invoiceNo,
      message:
        err instanceof Error
          ? `Google Pay Web Payment Request unavailable (${err.message}). Use the Google Pay app link or UPI QR below.`
          : 'Google Pay Web Payment Request unavailable in this browser.',
    };
  }

  const canPay = await checkCanMakePayment(request, options.storage);
  if (!canPay) {
    options.onNotReady?.(deeplinkUrl);
    return {
      outcome: 'not_ready',
      deeplinkUrl,
      tr,
      invoiceNo,
      message:
        'Google Pay is not ready to pay in this browser session. Open Google Pay app directly or scan the UPI QR code below.',
    };
  }

  const timeoutMs = options.timeoutMs ?? GOOGLE_PAY_PAYMENT_TIMEOUT_MS;
  let timedOut = false;
  const timeoutHandle = globalThis.setTimeout(() => {
    timedOut = true;
    void request?.abort().catch(() => {
      // Ignore if payment is already finalizing
    });
  }, timeoutMs);

  try {
    const instrument = await request.show();
    globalThis.clearTimeout(timeoutHandle);
    const instrumentJson = paymentResponseToJsonString(instrument);
    const result = await processResponse(instrument, {
      endpoint: options.endpoint,
      orderNumber: options.orderNumber,
      tr,
      invoiceNo,
      amountInRupees: options.amountInRupees,
      fetchFn: options.fetchFn,
    });

    if (!result.ok) {
      return {
        outcome: 'error',
        deeplinkUrl,
        tr,
        invoiceNo,
        message: result.message || 'Google Pay server authorization failed.',
      };
    }

    return {
      outcome: 'success',
      transactionId: result.transactionId || `GPAY_${tr}`,
      tr: result.tr || tr,
      invoiceNo: result.invoiceNo || invoiceNo,
      deeplinkUrl,
      message: result.message,
      instrumentJson,
    };
  } catch (err) {
    globalThis.clearTimeout(timeoutHandle);
    const errName =
      err && typeof err === 'object' && 'name' in err
        ? String((err as { name: unknown }).name)
        : '';

    if (errName === 'NotSupportedError') {
      return {
        outcome: 'not_supported',
        deeplinkUrl,
        tr,
        invoiceNo,
        message:
          'Google Pay Web Payment Request is not supported on this device. Tap "Open Google Pay App" or scan the UPI QR code to pay.',
      };
    }
    if (errName === 'AbortError' || timedOut) {
      return {
        outcome: 'cancelled',
        deeplinkUrl,
        tr,
        invoiceNo,
        message: timedOut
          ? 'Google Pay payment timed out after 20 minutes.'
          : 'Google Pay payment request was cancelled before completion.',
      };
    }
    return {
      outcome: 'error',
      deeplinkUrl,
      tr,
      invoiceNo,
      message:
        err instanceof Error
          ? err.message
          : 'Unable to complete Google Pay Web Payment Request.',
    };
  }
}
