import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileDown,
  Lock,
  Mail,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  XCircle,
} from 'lucide-react';
import QRCode from 'qrcode';
import { PRODUCTS } from '../data/catalog';
import {
  CartItem,
  OrderEmailNotification,
  OrderRecord,
  PendingCheckoutDraft,
} from '../types/store';
import { triggerOrderPdfDownload } from '../utils/orderPdf';
import {
  buildUpiAppDeepLinks,
  buildUpiHandleSuggestion,
  buildUpiPaymentUri,
  calculateCartTotals,
  canPlaceOrder,
  DEFAULT_MERCHANT_UPI_VPA,
  formatINR,
  formatMaskedPaymentLabel,
  generateOrderNumber,
  generatePaymentReference,
  isPaymentMethodAvailable,
  ORDER_TIMELINE_STEPS,
  resolveAvailablePaymentMethod,
  sanitizeMerchantUpiName,
  validatePaymentDetails,
} from '../utils/storeLogic';
import {
  createRazorpayServerOrder,
  fetchRazorpayGatewayConfig,
  openLiveRazorpayCheckout,
  verifyRazorpayPaymentOnServer,
} from '../services/razorpayService';
import { fetchGooglePayGatewayConfig } from '../services/googlePayService';
import {
  cancelYoupiPaymentSession,
  createYoupiPaymentSession,
  fetchYoupiGatewayConfig,
  fetchYoupiPaymentStatus,
  isSafeYoupiCheckoutUrl,
  YoupiSessionResponse,
} from '../services/youpiService';
import {
  buildGooglePayDeeplink,
  buildGooglePayGstBreakup,
  buildGooglePayInstruments,
  buildGooglePayOrderDetails,
  formatIstInvoiceDate,
  launchGooglePayWebRequest,
} from '../utils/googlePayWeb';
import { buildOrderDeliverySchedule } from '../utils/gmailMime';
import { ProductArt } from './ProductArt';
import { GPayLogo, UpiQuickPayButtons } from './UpiAppLogos';

interface PaymentGatewayViewProps {
  items: CartItem[];
  appliedCoupon: string | null;
  draft: PendingCheckoutDraft | null;
  authReady: boolean;
  isAuthenticated: boolean;
  authUserUid?: string | null;
  latestNotification?: OrderEmailNotification | null;
  onEditDelivery: () => void;
  onRequireLogin: () => void;
  onPlaceOrder: (order: OrderRecord) => boolean;
  onTrackOrder: (orderNumber: string) => void;
  onContinueShopping: () => void;
}

export const PaymentGatewayView: React.FC<PaymentGatewayViewProps> = ({
  items,
  appliedCoupon,
  draft,
  authReady,
  isAuthenticated,
  authUserUid = null,
  latestNotification,
  onEditDelivery,
  onRequireLogin,
  onPlaceOrder,
  onTrackOrder,
  onContinueShopping,
}) => {
  const [method, setMethod] = useState<'UPI' | 'Card' | 'COD'>(() =>
    resolveAvailablePaymentMethod(draft?.preferredMethod)
  );
  const [upiMode, setUpiMode] = useState<'vpa' | 'qr'>('qr');
  const [upiId, setUpiId] = useState('');
  const [qrConfirmed, setQrConfirmed] = useState(false);

  const [cardHolder, setCardHolder] = useState(draft?.customerName ?? '');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');

  const [codConfirmed, setCodConfirmed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const [gatewayProvider, setGatewayProvider] = useState<'youpi' | 'razorpay' | 'gpay'>('youpi');
  const [gatewayMode, setGatewayMode] = useState<'live' | 'sandbox'>('sandbox');
  const [youpiMode, setYoupiMode] = useState<'live' | 'sandbox'>('sandbox');
  const [youpiConfigured, setYoupiConfigured] = useState(false);
  const [youpiSession, setYoupiSession] = useState<YoupiSessionResponse | null>(null);
  const [youpiPendingOrderNo, setYoupiPendingOrderNo] = useState<string | null>(null);
  const [youpiUtr, setYoupiUtr] = useState('');
  const [youpiStatusLoading, setYoupiStatusLoading] = useState(false);
  const [gpayMode, setGpayMode] = useState<'live' | 'sandbox'>('sandbox');
  const [gpayMcc, setGpayMcc] = useState('5977');
  const [gpayGstIn, setGpayGstIn] = useState('29ABCDE1234F2Z5');
  const [gpayFallback, setGpayFallback] = useState<{
    deeplinkUrl: string;
    message: string;
  } | null>(null);
  const [gpayManualConfirmed, setGpayManualConfirmed] = useState(false);
  const [merchantVpa, setMerchantVpa] = useState(DEFAULT_MERCHANT_UPI_VPA);
  const [merchantName, setMerchantName] = useState('kcross india store');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [launchedUpiApp, setLaunchedUpiApp] = useState<string | null>(null);
  const [activeRazorpayOrderId, setActiveRazorpayOrderId] = useState<string | null>(null);
  const [qrTxRef, setQrTxRef] = useState<string>(
    () => `KCROSS${Date.now().toString(36).slice(-6).toUpperCase()}`
  );
  const [isProcessing, setIsProcessing] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);
  const prevDraftRef = useRef<PendingCheckoutDraft | null>(draft);

  const totals = calculateCartTotals(items, appliedCoupon);

  useEffect(() => {
    let active = true;
    void fetchRazorpayGatewayConfig().then((cfg) => {
      if (!active) return;
      setGatewayMode(cfg.mode);
      if (cfg.merchantVpa) setMerchantVpa(cfg.merchantVpa);
      if (cfg.merchantName) setMerchantName(sanitizeMerchantUpiName(cfg.merchantName));
    });
    void fetchGooglePayGatewayConfig().then((cfg) => {
      if (!active) return;
      setGpayMode(cfg.mode);
      if (cfg.merchantVpa) setMerchantVpa(cfg.merchantVpa);
      if (cfg.merchantName) setMerchantName(sanitizeMerchantUpiName(cfg.merchantName));
      if (cfg.mcc) setGpayMcc(cfg.mcc);
      if (cfg.gstIn) setGpayGstIn(cfg.gstIn);
    });
    void fetchYoupiGatewayConfig().then((cfg) => {
      if (!active) return;
      setYoupiMode(cfg.mode);
      setYoupiConfigured(cfg.configured);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const prevDraft = prevDraftRef.current;
    if (draft?.preferredMethod && draft.preferredMethod !== prevDraft?.preferredMethod) {
      setMethod(resolveAvailablePaymentMethod(draft.preferredMethod));
    }
    if (draft?.customerName) {
      setCardHolder((prev) =>
        !prev.trim() || prev === prevDraft?.customerName ? draft.customerName : prev
      );
    }
    prevDraftRef.current = draft;
    setErrors({});
    setGatewayError(null);
  }, [draft]);

  useEffect(() => {
    setConfirmedOrder(null);
    setCardHolder(draft?.customerName ?? '');
    setErrors({});
    setGatewayError(null);
    setGpayFallback(null);
    setGpayManualConfirmed(false);
  }, [authUserUid, isAuthenticated]);

  useEffect(() => {
    setQrConfirmed(false);
    setGpayFallback(null);
    setGpayManualConfirmed(false);
    setLaunchedUpiApp(null);
    setActiveRazorpayOrderId(null);
    setQrTxRef(`KCROSS${Date.now().toString(36).slice(-6).toUpperCase()}`);
  }, [totals.total]);

  const gpayPreview = useMemo(() => {
    if (totals.total < 1) return null;
    try {
      const cleanName = sanitizeMerchantUpiName(merchantName);
      const invoiceDate = formatIstInvoiceDate(new Date());
      const invoiceNo = `INV-${qrTxRef}`;
      const gstBreakup = buildGooglePayGstBreakup(totals.total, 18);
      const instruments = buildGooglePayInstruments({
        payeeVpa: merchantVpa,
        payeeName: cleanName,
        transactionRef: qrTxRef,
        mcc: gpayMcc,
        transactionNote: `Purchase in ${cleanName}`,
        amountInRupees: totals.total,
        invoiceNo,
        invoiceDate,
        gstIn: gpayGstIn,
      });
      const details = buildGooglePayOrderDetails({
        totalAmountInRupees: totals.total,
        subtotalInRupees: totals.subtotal,
        couponDiscountInRupees: totals.couponDiscount,
        couponCode: totals.couponCode,
        shippingFeeInRupees: totals.shippingFee,
        itemCount: totals.itemCount,
      });
      const deeplinkUrl = buildGooglePayDeeplink({
        payeeVpa: merchantVpa,
        payeeName: cleanName,
        amountInRupees: totals.total,
        transactionRef: qrTxRef,
        transactionNote: `Purchase in ${cleanName}`,
      });
      return {
        instruments,
        details,
        gstBreakup,
        invoiceNo,
        invoiceDate,
        deeplinkUrl,
      };
    } catch {
      return null;
    }
  }, [
    merchantVpa,
    merchantName,
    totals.total,
    totals.subtotal,
    totals.couponDiscount,
    totals.couponCode,
    totals.shippingFee,
    totals.itemCount,
    qrTxRef,
    gpayMcc,
    gpayGstIn,
  ]);

  const upiUri = useMemo(() => {
    if (totals.total < 1) return '';
    try {
      return buildUpiPaymentUri({
        payeeVpa: merchantVpa,
        payeeName: sanitizeMerchantUpiName(merchantName),
        amountInRupees: totals.total,
        transactionNote: `${sanitizeMerchantUpiName(merchantName)} order`,
        transactionRef: activeRazorpayOrderId ?? qrTxRef,
      });
    } catch {
      return '';
    }
  }, [merchantVpa, merchantName, totals.total, activeRazorpayOrderId, qrTxRef]);

  const upiAppLinks = useMemo(() => buildUpiAppDeepLinks(upiUri), [upiUri]);

  useEffect(() => {
    if (!upiUri) {
      setQrDataUrl(null);
      return;
    }
    let active = true;
    void QRCode.toDataURL(upiUri, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#000000',
        light: '#FFFFFF',
      },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [upiUri]);

  const clearFieldError = (field: string) => {
    setGatewayError(null);
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleCopyVpa = async () => {
    try {
      await navigator.clipboard?.writeText(merchantVpa);
      setCopiedVpa(true);
      window.setTimeout(() => setCopiedVpa(false), 2000);
    } catch {
      // Ignore clipboard permission denials cleanly
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `kcross-upi-qr-${Math.round(totals.total)}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const orderGate = canPlaceOrder({
    authReady,
    isAuthenticated,
    itemCount: items.length,
  });

  if (!authReady) {
    return (
      <section className="py-12 max-w-xl mx-auto">
        <div className="rounded-2xl border border-[#EFE3E3] bg-white p-8 text-center space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
            Verifying Account
          </p>
          <h1 className="font-display text-2xl font-medium text-[#241115]">
            Checking customer session...
          </h1>
          <p className="text-sm text-[#755A60]">
            Your order payment page unlocks right after session verification completes.
          </p>
        </div>
      </section>
    );
  }

  if (!isAuthenticated) {
    return (
      <section className="py-12 max-w-xl mx-auto">
        <div className="rounded-2xl border border-[#EFE3E3] bg-white p-8 text-center space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
            Account Login Required
          </p>
          <h1 className="font-display text-2xl font-medium text-[#241115]">
            Sign in required before payment
          </h1>
          <p className="text-sm text-[#755A60]">
            Please sign in with Email ID or Google before accessing payment options and placing an order.
          </p>
          <button
            type="button"
            onClick={onRequireLogin}
            className="rounded-lg bg-[#B91C1C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#991B1B]"
          >
            Sign In to Continue
          </button>
        </div>
      </section>
    );
  }

  if (confirmedOrder) {
    const activeNotif =
      latestNotification && latestNotification.orderNumber === confirmedOrder.orderNumber
        ? latestNotification
        : confirmedOrder.emailNotifications?.[0] ?? null;

    const confirmedSchedule = buildOrderDeliverySchedule(confirmedOrder, confirmedOrder.status);
    return (
      <section className="py-8 sm:py-12 max-w-3xl mx-auto space-y-6">
        {/* Progress Stepper */}
        <nav aria-label="Checkout progress" className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#755A60]">
          <span>1. Delivery</span>
          <span aria-hidden="true">→</span>
          <span>2. Payment</span>
          <span aria-hidden="true">→</span>
          <span className="text-[#1E462A]">3. Payment &amp; Order Confirmed</span>
        </nav>

        <div className="rounded-2xl border border-[#C6DFCB] bg-[#F3FAF5] p-6 sm:p-8 space-y-3">
          <div className="flex items-center gap-2.5 text-[#1E462A]">
            <CheckCircle2 className="h-6 w-6 shrink-0" aria-hidden="true" />
            <h1 className="font-display text-2xl sm:text-3xl font-medium">
              Payment Complete &amp; Order Placed
            </h1>
          </div>
          <p className="text-sm text-[#2D5A3B]">
            Order <strong className="font-mono-num">{confirmedOrder.orderNumber}</strong> is now at{' '}
            <strong>Placed</strong> stage. Payment reference{' '}
            <strong className="font-mono-num">{confirmedOrder.paymentRef}</strong> recorded
            {confirmedOrder.razorpayOrderId ? (
              <>
                {' '}
                (Razorpay Order <strong className="font-mono-num">{confirmedOrder.razorpayOrderId}</strong>).
              </>
            ) : confirmedOrder.gpayInvoiceNo ? (
              <>
                {' '}
                (Google Pay Invoice <strong className="font-mono-num">{confirmedOrder.gpayInvoiceNo}</strong>).
              </>
            ) : (
              '.'
            )}
          </p>
          <p className="text-xs text-[#2D5A3B]">
            <strong>Delivery Schedule:</strong> {confirmedSchedule.estimatedDeliveryWindow} ·{' '}
            {confirmedSchedule.dispatchCutoffLabel}
          </p>
          <div className="inline-flex items-center gap-2 rounded-lg border border-[#C6DFCB] bg-white px-3.5 py-2 text-xs text-[#1E462A]">
            <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {activeNotif
                ? `Automated status email dispatched to ${activeNotif.recipientEmail} (${activeNotif.stage})`
                : `Automated status email notification triggered for ${confirmedOrder.email}`}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#EFE3E3] bg-white p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-b border-[#F7EAEC] pb-5 text-xs">
            <div>
              <span className="text-[#755A60] block">Delivering To</span>
              <p className="mt-1 font-semibold text-sm text-[#241115]">
                {confirmedOrder.customerName}
              </p>
              <p className="text-[#593E43]">
                {confirmedOrder.address}, {confirmedOrder.city} — {confirmedOrder.pinCode}
              </p>
            </div>
            <div className="sm:text-right">
              <span className="text-[#755A60] block">Payment Details</span>
              <p className="mt-1 font-semibold text-sm text-[#241115]">
                {confirmedOrder.paymentLabel || confirmedOrder.paymentMethod}
              </p>
              <p className="font-mono-num text-[#593E43]">
                Ref:{' '}
                {confirmedOrder.razorpayPaymentId ||
                  confirmedOrder.gpayTransactionId ||
                  confirmedOrder.paymentRef}
              </p>
              {confirmedOrder.razorpayOrderId && (
                <p className="font-mono-num text-[11px] text-[#755A60]">
                  Razorpay Order: {confirmedOrder.razorpayOrderId}
                </p>
              )}
              {confirmedOrder.gpayInvoiceNo && (
                <p className="font-mono-num text-[11px] text-[#755A60]">
                  GPay Invoice: {confirmedOrder.gpayInvoiceNo}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#755A60]">
              Items Ordered ({confirmedOrder.items.reduce((s, i) => s + i.quantity, 0)})
            </h2>
            {confirmedOrder.items.map((item) => (
              <div
                key={item.key}
                className="flex items-center gap-3 rounded-xl border border-[#F7EAEC] bg-[#FDFBF9] p-3 text-xs"
              >
                <ProductArt
                  form={item.visualForm}
                  brand={item.brand}
                  surfaceTone={item.surfaceTone}
                  accentTone={item.accentTone}
                  imageUrl={item.imageUrl ?? PRODUCTS.find((p) => p.id === item.productId)?.imageUrl}
                  imageAlt={item.name}
                  className="h-12 w-12 rounded-lg shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-[#241115] truncate">{item.name}</p>
                  <p className="text-[#755A60]">
                    {item.brand} · {item.variantLabel} × {item.quantity}
                  </p>
                </div>
                <span className="font-bold text-[#241115] tabular-nums">
                  {formatINR(item.price * item.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="flex justify-between border-t border-[#EFE3E3] pt-4 text-base font-bold text-[#241115] tabular-nums">
            <span>{confirmedOrder.paymentMethod === 'COD' ? 'Payable on Delivery' : 'Total Paid'}</span>
            <span>{formatINR(confirmedOrder.total)}</span>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => onTrackOrder(confirmedOrder.orderNumber)}
              className="flex-1 min-w-[200px] rounded-lg bg-[#B91C1C] px-5 py-3 text-sm font-semibold text-white hover:bg-[#991B1B]"
            >
              Track Order &amp; View Timeline
            </button>
            <button
              type="button"
              onClick={() => triggerOrderPdfDownload(confirmedOrder, PRODUCTS)}
              aria-label={`Download PDF invoice for order ${confirmedOrder.orderNumber}`}
              title="Download Tax Invoice PDF"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#EFE3E3] bg-white px-4 py-3 text-sm font-semibold text-[#241115] hover:border-[#B91C1C] hover:text-[#B91C1C]"
            >
              <FileDown className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
              <span>Download Invoice PDF</span>
            </button>
            <button
              type="button"
              onClick={onContinueShopping}
              className="rounded-lg border border-[#EFE3E3] bg-white px-5 py-3 text-sm font-semibold text-[#241115] hover:border-[#241115]"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!draft || items.length === 0) {
    return (
      <section className="py-12 max-w-xl mx-auto">
        <div className="rounded-2xl border border-[#EFE3E3] bg-white p-8 text-center space-y-4">
          <h1 className="font-display text-2xl font-medium text-[#241115]">
            No active checkout session
          </h1>
          <p className="text-sm text-[#755A60]">
            Add products to your bag and enter your delivery address first to proceed to payment.
          </p>
          <button
            type="button"
            onClick={onEditDelivery}
            className="rounded-lg bg-[#B91C1C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#991B1B]"
          >
            Open Shopping Bag
          </button>
        </div>
      </section>
    );
  }

  const handleRefreshYoupiStatus = async () => {
    if (!youpiSession?.paymentId) return;
    setYoupiStatusLoading(true);
    setGatewayError(null);
    try {
      const statusResp = await fetchYoupiPaymentStatus(youpiSession.paymentId);
      setYoupiSession((prev) =>
        prev
          ? {
              ...prev,
              status: statusResp.status,
              mode: statusResp.mode,
              utr: statusResp.utr ?? prev.utr,
            }
          : prev
      );
      if (statusResp.status === 'FAILED' || statusResp.status === 'EXPIRED' || statusResp.status === 'CANCELLED') {
        setGatewayError(`YouPI-PG session is ${statusResp.status}. You can start a new session below.`);
      }
    } catch (err) {
      setGatewayError(
        err instanceof Error ? err.message : 'Unable to refresh YouPI-PG payment status.'
      );
    } finally {
      setYoupiStatusLoading(false);
    }
  };

  const handleCancelYoupiSession = async () => {
    if (!youpiSession?.paymentId) return;
    setYoupiStatusLoading(true);
    setGatewayError(null);
    try {
      const res = await cancelYoupiPaymentSession(youpiSession.paymentId);
      setYoupiSession((prev) => (prev ? { ...prev, status: res.status } : prev));
      setYoupiPendingOrderNo(null);
    } catch (err) {
      setGatewayError(
        err instanceof Error ? err.message : 'Unable to cancel YouPI-PG payment session.'
      );
    } finally {
      setYoupiStatusLoading(false);
    }
  };

  const handleConfirmPaymentAndOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setGatewayError(null);
    if (!orderGate.allowed) {
      setGatewayError(orderGate.reason || 'Please sign in before confirming payment.');
      if (!isAuthenticated) {
        onRequireLogin();
      }
      return;
    }

    if (!isPaymentMethodAvailable(method)) {
      setMethod('UPI');
      setGatewayError(
        'Credit / Debit Card payments are temporarily unavailable. Please pay using UPI / QR Pay or Cash on Delivery.'
      );
      return;
    }

    const isYoupiDirect = method === 'UPI' && gatewayProvider === 'youpi';
    const isGooglePayDirect = method === 'UPI' && gatewayProvider === 'gpay';
    const cleanYoupiUtr = youpiUtr.trim().toUpperCase();
    const trimmedUpiId = upiId.trim();
    const paymentInput = {
      method,
      upiMode,
      upiId: trimmedUpiId,
      qrConfirmed: isGooglePayDirect || isYoupiDirect ? true : qrConfirmed,
      cardHolder,
      cardNumber,
      cardExpiry,
      cardCvv,
      codConfirmed,
    };

    if (isYoupiDirect && cleanYoupiUtr && !/^[A-Z0-9]{6,32}$/.test(cleanYoupiUtr)) {
      setErrors({ youpiUtr: 'Enter a valid 6–32 character alphanumeric UTR reference.' });
      return;
    }

    if (!isGooglePayDirect && !isYoupiDirect) {
      const validation = validatePaymentDetails(paymentInput);
      setErrors(validation);
      if (Object.keys(validation).length > 0) return;
    } else {
      setErrors({});
    }

    setIsProcessing(true);
    try {
      const orderNumber =
        method === 'UPI' && gatewayProvider === 'youpi' && youpiPendingOrderNo
          ? youpiPendingOrderNo
          : generateOrderNumber();
      let paymentLabel = formatMaskedPaymentLabel(paymentInput);
      let paymentRef = generatePaymentReference(method);
      let razorpayOrderId: string | undefined;
      let razorpayPaymentId: string | undefined;
      let gpayTransactionId: string | undefined;
      let gpayInvoiceNo: string | undefined;
      let youpiPaymentId: string | undefined;

      if ((method === 'UPI' || method === 'Card') && totals.total >= 1) {
        const isQrChannel = method === 'UPI' && upiMode === 'qr';

        if (gatewayProvider === 'youpi') {
          const verifiedStatuses = new Set([
            'OBSERVED_SUCCESS',
            'RECONCILED',
            'SUCCESS',
            'MANUAL_REVIEW',
          ]);
          const terminalStatuses = new Set(['FAILED', 'EXPIRED', 'CANCELLED']);
          const canReuseSession =
            youpiSession !== null &&
            !terminalStatuses.has(youpiSession.status) &&
            youpiPendingOrderNo === orderNumber;

          let session = canReuseSession ? youpiSession : null;
          if (!session) {
            session = await createYoupiPaymentSession({
              orderId: orderNumber,
              amountInRupees: totals.total,
              method: cleanYoupiUtr ? 'MANUAL_UPI' : 'UPI',
              customer: {
                name: draft.customerName.trim(),
                email: draft.email.trim(),
                ...(draft.phoneNumber?.trim() ? { phoneNumber: draft.phoneNumber.trim() } : {}),
              },
              description: `Order ${orderNumber} · kcross india store`,
              returnUrl:
                typeof window !== 'undefined'
                  ? `${window.location.origin}/?order=${encodeURIComponent(orderNumber)}`
                  : undefined,
              metadata: {
                city: draft.city.trim(),
                pinCode: draft.pinCode.trim(),
                ...(totals.couponCode ? { coupon: totals.couponCode } : {}),
                ...(cleanYoupiUtr ? { utr: cleanYoupiUtr } : {}),
              },
            });
            setYoupiSession(session);
            setYoupiMode(session.mode);
            setYoupiPendingOrderNo(orderNumber);
          } else if (session.mode === 'live' && !verifiedStatuses.has(session.status)) {
            const refreshed = await fetchYoupiPaymentStatus(session.paymentId);
            session = {
              ...session,
              status: refreshed.status,
              mode: refreshed.mode,
              utr: refreshed.utr ?? session.utr,
            };
            setYoupiSession(session);
            setYoupiMode(refreshed.mode);
          }

          if (terminalStatuses.has(session.status)) {
            setYoupiPendingOrderNo(null);
            throw new Error(
              `YouPI-PG payment session ended with status ${session.status}. Please try again.`
            );
          }

          if (
            session.mode === 'live' &&
            !verifiedStatuses.has(session.status) &&
            !cleanYoupiUtr
          ) {
            setGatewayError(
              'Complete the UPI payment in the YouPI-PG Checkout window, then click Check Status or enter your UTR reference to confirm.'
            );
            setIsProcessing(false);
            return;
          }

          youpiPaymentId = session.paymentId;
          paymentRef = cleanYoupiUtr || session.utr || session.paymentId;
          paymentLabel =
            session.mode === 'live'
              ? `YouPI-PG UPI (${verifiedStatuses.has(session.status) ? session.status : 'MANUAL_REVIEW'})`
              : 'YouPI-PG (Sandbox UPI)';
        } else if (gatewayProvider === 'gpay') {
          const cleanName = sanitizeMerchantUpiName(merchantName);
          const tr = qrTxRef;
          const invoiceNo = gpayPreview?.invoiceNo || `INV-${tr}`;
          const orderUrl =
            typeof window !== 'undefined'
              ? `${window.location.origin}/?order=${encodeURIComponent(orderNumber)}`
              : undefined;

          if (gpayManualConfirmed) {
            const resp = await fetch('/api/payments/gpay/process', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                methodName: 'https://tez.google.com/pay',
                details: { channel: 'gpay_upi_deeplink_qr', tr },
                orderNumber,
                tr,
                invoiceNo,
                amountInRupees: totals.total,
              }),
            });
            const verified = (await resp.json().catch(() => ({}))) as {
              ok?: boolean;
              transactionId?: string;
              invoiceNo?: string;
              message?: string;
            };
            if (!resp.ok || !verified.ok) {
              throw new Error(verified.message || 'Unable to verify Google Pay UPI reference.');
            }
            gpayTransactionId = verified.transactionId || `GPAY_${tr}`;
            gpayInvoiceNo = verified.invoiceNo || invoiceNo;
            paymentRef = gpayTransactionId;
            paymentLabel = 'Google Pay UPI (GPay App / QR)';
          } else {
            const outcome = await launchGooglePayWebRequest({
              orderNumber,
              payeeVpa: merchantVpa,
              payeeName: cleanName,
              amountInRupees: totals.total,
              subtotalInRupees: totals.subtotal,
              couponDiscountInRupees: totals.couponDiscount,
              couponCode: totals.couponCode,
              shippingFeeInRupees: totals.shippingFee,
              itemCount: totals.itemCount,
              mcc: gpayMcc,
              gstIn: gpayGstIn,
              orderUrl,
              transactionRef: tr,
              invoiceNo,
            });

            if (outcome.outcome === 'success') {
              gpayTransactionId = outcome.transactionId;
              gpayInvoiceNo = outcome.invoiceNo;
              paymentRef = outcome.transactionId;
              paymentLabel = 'Google Pay (Web Pay)';
            } else if (
              outcome.outcome === 'not_ready' ||
              outcome.outcome === 'not_supported' ||
              outcome.outcome === 'unsupported'
            ) {
              setGpayFallback({
                deeplinkUrl: outcome.deeplinkUrl,
                message: outcome.message,
              });
              setGatewayError(outcome.message);
              setIsProcessing(false);
              return;
            } else {
              throw new Error(outcome.message);
            }
          }
        } else {
          const orderResponse = await createRazorpayServerOrder({
            amountInRupees: totals.total,
            receipt: orderNumber,
            customerName: draft.customerName.trim(),
            email: draft.email.trim(),
            method,
            channel: isQrChannel ? 'upi_qr' : 'standard',
            notes: {
              city: draft.city.trim(),
              pinCode: draft.pinCode.trim(),
              ...(isQrChannel ? { channel: 'upi_qr', qrRef: qrTxRef } : {}),
              ...(draft.phoneNumber?.trim() ? { contact: draft.phoneNumber.trim() } : {}),
              ...(totals.couponCode ? { coupon: totals.couponCode } : {}),
            },
          });

          setGatewayMode(orderResponse.mode);
          setActiveRazorpayOrderId(orderResponse.order.id);
          razorpayOrderId = orderResponse.order.id;

          if (!isQrChannel && orderResponse.mode === 'live' && orderResponse.keyId) {
            const checkoutResp = await openLiveRazorpayCheckout({
              keyId: orderResponse.keyId,
              order: orderResponse.order,
              customerName: draft.customerName.trim(),
              email: draft.email.trim(),
              contact: draft.phoneNumber?.trim(),
              preferredMethod: method === 'UPI' ? 'upi' : 'card',
              ...(method === 'UPI' && trimmedUpiId ? { upiVpa: trimmedUpiId } : {}),
              address: `${draft.address.trim()}, ${draft.city.trim()} - ${draft.pinCode.trim()}`,
              description: `Order ${orderNumber} · kcross india store`,
            });
            const verified = await verifyRazorpayPaymentOnServer({
              razorpay_order_id: checkoutResp.razorpay_order_id,
              razorpay_payment_id: checkoutResp.razorpay_payment_id,
              razorpay_signature: checkoutResp.razorpay_signature,
              mode: 'live',
            });
            razorpayPaymentId = verified.razorpay_payment_id;
            paymentRef = verified.razorpay_payment_id;
          } else {
            const syntheticPayId = isQrChannel
              ? `pay_QR${Date.now().toString(36).slice(-6).toUpperCase()}`
              : `pay_${Math.random().toString(36).slice(2, 10).toUpperCase()}${Date.now().toString(36).slice(-4).toUpperCase()}`;
            const verified = await verifyRazorpayPaymentOnServer({
              razorpay_order_id: orderResponse.order.id,
              razorpay_payment_id: syntheticPayId,
              razorpay_signature: orderResponse.sandboxToken || '',
              mode: 'sandbox',
            });
            razorpayPaymentId = verified.razorpay_payment_id;
            paymentRef = isQrChannel
              ? `UPIQR-${qrTxRef.slice(-6)}`
              : verified.razorpay_payment_id;
          }
        }
      }

      const placedAt = new Date().toISOString();
      const placedStep = ORDER_TIMELINE_STEPS[0];
      const gatewayRefId = youpiPaymentId || razorpayOrderId || gpayInvoiceNo;
      const newOrder: OrderRecord = {
        ...(authUserUid ? { uid: authUserUid } : {}),
        orderNumber,
        placedAt,
        status: 'Confirmed',
        paymentMethod: method,
        paymentRef,
        paymentLabel,
        ...(razorpayOrderId ? { razorpayOrderId } : {}),
        ...(razorpayPaymentId ? { razorpayPaymentId } : {}),
        ...(gpayTransactionId ? { gpayTransactionId } : {}),
        ...(gpayInvoiceNo ? { gpayInvoiceNo } : {}),
        customerName: draft.customerName.trim(),
        email: draft.email.trim(),
        address: draft.address.trim(),
        city: draft.city.trim(),
        pinCode: draft.pinCode.trim(),
        items: [...items],
        subtotal: totals.subtotal,
        couponCode: totals.couponCode,
        couponDiscount: totals.couponDiscount,
        shippingFee: totals.shippingFee,
        total: totals.total,
        estimatedDelivery: 'Dispatching within 24 hours · 2–4 working days',
        statusHistory: [
          {
            status: 'Confirmed',
            stage: placedStep.stage,
            timestamp: placedAt,
            title: placedStep.title,
            description: `${placedStep.description} (${paymentLabel}${gatewayRefId ? ` · ${gatewayRefId}` : ''})`,
          },
        ],
      };

      const placed = onPlaceOrder(newOrder);
      if (placed) {
        setConfirmedOrder(newOrder);
      }
    } catch (err) {
      setGatewayError(
        err instanceof Error ? err.message : 'Unable to process payment right now.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <section className="py-8 sm:py-10 space-y-6">
      {/* Header & Stepper */}
      <div className="border-b border-[#EFE3E3] pb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <nav
            aria-label="Checkout progress"
            className="flex items-center gap-2 text-xs font-semibold text-[#755A60]"
          >
            <button type="button" onClick={onEditDelivery} className="hover:text-[#241115] underline">
              1. Bag &amp; Delivery
            </button>
            <span aria-hidden="true">→</span>
            <span className="text-[#B91C1C]">2. Payment Page</span>
            <span aria-hidden="true">→</span>
            <span>3. Order Placed</span>
          </nav>
          <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-medium text-[#241115]">
            Complete Payment
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#755A60]">
            Choose UPI / QR Pay or Cash on Delivery to place order{' '}
            <strong className="text-[#241115] tabular-nums">{formatINR(totals.total)}</strong>{' '}
            <span className="text-[#8E7379]">(Credit / Debit Card temporarily unavailable)</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={onEditDelivery}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#EFE3E3] bg-white px-3.5 py-2 text-xs font-semibold text-[#241115] hover:border-[#241115]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Edit Delivery Details</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
        {/* Left: Payment Pages */}
        <form
          onSubmit={handleConfirmPaymentAndOrder}
          noValidate
          className="lg:col-span-7 rounded-2xl border border-[#EFE3E3] bg-white p-5 sm:p-7 space-y-6"
        >
          {/* Payment Page Method Selector */}
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wider text-[#755A60] mb-2.5">
              Select Payment Method
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" role="tablist" aria-label="Payment method">
              {(
                [
                  { id: 'UPI', label: 'UPI / QR Pay', sub: 'GPay, Paytm, BHIM', Icon: Smartphone },
                  { id: 'Card', label: 'Credit / Debit Card', sub: 'Temporarily unavailable', Icon: CreditCard },
                  { id: 'COD', label: 'Cash on Delivery', sub: 'Zero extra fee', Icon: Banknote },
                ] as const
              ).map(({ id, label, sub, Icon }) => {
                const available = isPaymentMethodAvailable(id);
                const active = available && method === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    disabled={!available}
                    aria-disabled={!available}
                    aria-selected={active}
                    onClick={() => {
                      if (!available) return;
                      setMethod(id);
                      setErrors({});
                      setGatewayError(null);
                    }}
                    className={`rounded-xl border p-3.5 text-left transition-colors ${
                      !available
                        ? 'border-[#EFE3E3] bg-[#FAF3F4]/70 text-[#8E7379] cursor-not-allowed opacity-80'
                        : active
                        ? 'border-[#B91C1C] bg-[#FDF2F4]'
                        : 'border-[#EFE3E3] bg-[#FDFBF9] hover:border-[#241115]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Icon
                        className={`h-4 w-4 ${
                          !available
                            ? 'text-[#8E7379]'
                            : active
                            ? 'text-[#B91C1C]'
                            : 'text-[#593E43]'
                        }`}
                        aria-hidden="true"
                      />
                      <span
                        className={`text-xs font-semibold ${
                          !available ? 'text-[#593E43]' : 'text-[#241115]'
                        }`}
                      >
                        {label}
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-[11px] ${
                        !available ? 'font-medium text-[#991B1B]' : 'text-[#755A60]'
                      }`}
                    >
                      {sub}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sub-Page 1: UPI Payment */}
          {method === 'UPI' && (
            <div className="space-y-4 border-t border-[#F7EAEC] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-xl font-medium text-[#241115]">
                  UPI Instant Payment
                </h2>
                {gatewayProvider === 'razorpay' && (
                <div className="inline-flex rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] p-0.5 text-xs font-semibold">
                  <button
                    type="button"
                    aria-pressed={upiMode === 'qr'}
                    onClick={() => {
                      setUpiMode('qr');
                      setErrors({});
                      setGatewayError(null);
                    }}
                    className={`rounded-md px-3 py-1.5 ${
                      upiMode === 'qr' ? 'bg-white text-[#241115] shadow-sm' : 'text-[#755A60]'
                    }`}
                  >
                    Scan QR Code
                  </button>
                  <button
                    type="button"
                    aria-pressed={upiMode === 'vpa'}
                    onClick={() => {
                      setUpiMode('vpa');
                      setErrors({});
                      setGatewayError(null);
                    }}
                    className={`rounded-md px-3 py-1.5 ${
                      upiMode === 'vpa' ? 'bg-white text-[#241115] shadow-sm' : 'text-[#755A60]'
                    }`}
                  >
                    Enter UPI ID
                  </button>
                </div>
                )}
              </div>

              {/* Payment Gateway Selector: YouPI-PG vs Razorpay vs Google Pay */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EFE3E3] bg-[#FDFBF9] px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-[#593E43]">Payment Gateway</span>
                <div
                  className="inline-flex flex-wrap rounded-lg border border-[#EFE3E3] bg-white p-0.5 font-semibold gap-0.5"
                  role="group"
                  aria-label="Payment gateway provider"
                >
                  <button
                    type="button"
                    aria-pressed={gatewayProvider === 'youpi'}
                    onClick={() => {
                      setGatewayProvider('youpi');
                      setErrors({});
                      setGatewayError(null);
                      setGpayFallback(null);
                    }}
                    className={`rounded-md px-3 py-1.5 whitespace-nowrap transition-colors ${
                      gatewayProvider === 'youpi'
                        ? 'bg-[#1E462A] text-white'
                        : 'text-[#593E43] hover:text-[#241115]'
                    }`}
                  >
                    YouPI-PG
                  </button>
                  <button
                    type="button"
                    aria-pressed={gatewayProvider === 'razorpay'}
                    onClick={() => {
                      setGatewayProvider('razorpay');
                      setGatewayError(null);
                      setGpayFallback(null);
                    }}
                    className={`rounded-md px-3 py-1.5 whitespace-nowrap transition-colors ${
                      gatewayProvider === 'razorpay'
                        ? 'bg-[#241115] text-white'
                        : 'text-[#593E43] hover:text-[#241115]'
                    }`}
                  >
                    Razorpay
                  </button>
                  <button
                    type="button"
                    aria-pressed={gatewayProvider === 'gpay'}
                    onClick={() => {
                      setGatewayProvider('gpay');
                      setErrors({});
                      setGatewayError(null);
                      setGpayFallback(null);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 whitespace-nowrap transition-colors ${
                      gatewayProvider === 'gpay'
                        ? 'bg-[#1A73E8] text-white'
                        : 'text-[#593E43] hover:text-[#241115]'
                    }`}
                  >
                    <GPayLogo className="h-4 w-4" />
                    <span>Google Pay</span>
                  </button>
                </div>
              </div>

              {gatewayProvider === 'youpi' ? (
                <div className="rounded-xl border border-[#CFE3D4] bg-[#F4FAF6] p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CFE3D4] pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1E462A] text-white">
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[#241115]">
                          YouPI-PG Self-Hosted UPI Gateway
                        </p>
                        <p className="text-[11px] text-[#593E43]">
                          {youpiMode === 'live'
                            ? 'Connected to live YouPI-PG V2 Payment Core'
                            : 'Sandbox Mode · INR'}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono-num text-sm font-bold text-[#1E462A] tabular-nums">
                      {formatINR(totals.total)}
                    </span>
                  </div>

                  {!youpiConfigured && (
                    <p className="rounded-lg border border-[#CFE3D4] bg-white px-3.5 py-2.5 text-[11px] text-[#593E43] leading-relaxed">
                      Running in <strong>Sandbox Mode</strong> until your self-hosted YouPI-PG
                      service is connected. Start YouPI-PG separately and set{' '}
                      <span className="font-mono-num text-[#241115]">YOUPI_API_URL</span>,{' '}
                      <span className="font-mono-num text-[#241115]">YOUPI_MERCHANT_ID</span>,{' '}
                      <span className="font-mono-num text-[#241115]">YOUPI_MERCHANT_API_KEY</span>
                      , and{' '}
                      <span className="font-mono-num text-[#241115]">YOUPI_WEBHOOK_SECRET</span>{' '}
                      on the server.
                    </p>
                  )}

                  {youpiSession && (
                    <div className="rounded-lg border border-[#CFE3D4] bg-white p-3.5 space-y-3 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <span className="text-[#755A60] block text-[11px]">Payment ID</span>
                          <span className="font-mono-num font-semibold text-[#241115] break-all">
                            {youpiSession.paymentId}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#755A60] block text-[11px]">Status</span>
                          <span className="font-mono-num font-semibold text-[#1E462A]">
                            {youpiSession.status}
                            {typeof youpiSession.queuePosition === 'number'
                              ? ` · Queue #${youpiSession.queuePosition}`
                              : ''}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {isSafeYoupiCheckoutUrl(youpiSession.checkoutUrl) && (
                          <a
                            href={youpiSession.checkoutUrl!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E462A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#163620]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Open YouPI-PG Checkout</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={handleRefreshYoupiStatus}
                          disabled={youpiStatusLoading}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CFE3D4] bg-[#F4FAF6] px-3 py-2 text-xs font-semibold text-[#1E462A] hover:bg-[#E7F4EB] disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${youpiStatusLoading ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          <span>Check Status</span>
                        </button>
                        {youpiSession.status !== 'CANCELLED' &&
                          youpiSession.status !== 'FAILED' &&
                          youpiSession.status !== 'EXPIRED' && (
                            <button
                              type="button"
                              onClick={handleCancelYoupiSession}
                              disabled={youpiStatusLoading}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#EFE3E3] bg-white px-3 py-2 text-xs font-semibold text-[#755A60] hover:border-[#B91C1C] hover:text-[#B91C1C] disabled:opacity-60"
                            >
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Cancel Session</span>
                            </button>
                          )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label
                      htmlFor="youpi-utr"
                      className="block text-xs font-medium text-[#593E43]"
                    >
                      Optional UTR / Bank Reference (for Manual UPI verification)
                    </label>
                    <input
                      id="youpi-utr"
                      type="text"
                      value={youpiUtr}
                      onChange={(e) => {
                        setYoupiUtr(e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 32));
                        if (errors.youpiUtr) {
                          setErrors((prev) => {
                            const next = { ...prev };
                            delete next.youpiUtr;
                            return next;
                          });
                        }
                      }}
                      placeholder="e.g. 423198765432"
                      className="w-full rounded-lg border border-[#CFE3D4] bg-white px-3.5 py-2.5 text-sm font-mono-num text-[#241115] placeholder:text-[#A08A8E] focus:border-[#1E462A] focus:outline-none"
                    />
                    {errors.youpiUtr && (
                      <p className="text-xs text-[#B91C1C]">{errors.youpiUtr}</p>
                    )}
                  </div>
                </div>
              ) : gatewayProvider === 'gpay' ? (
                <div className="rounded-xl border border-[#DCE8FC] bg-[#F6F9FF] p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE8FC] pb-3">
                    <div className="flex items-center gap-2.5">
                      <GPayLogo className="h-8 w-8" />
                      <div>
                        <p className="text-sm font-semibold text-[#241115]">
                          Google Pay Web Payment Request
                        </p>
                        <p className="text-[11px] text-[#593E43]">
                          Native browser sheet via <span className="font-mono-num">https://tez.google.com/pay</span>
                        </p>
                      </div>
                    </div>
                    <span className="font-mono-num text-sm font-bold text-[#1A73E8] tabular-nums">
                      {formatINR(totals.total)}
                    </span>
                  </div>

                  {gpayPreview && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] rounded-lg border border-[#DCE8FC] bg-white p-3.5">
                      <div>
                        <span className="text-[#755A60] block">Merchant Payee VPA (pa)</span>
                        <span className="font-mono-num font-semibold text-[#241115]">
                          {gpayPreview.instruments[0].data.pa}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#755A60] block">Transaction Ref (tr)</span>
                        <span className="font-mono-num font-semibold text-[#241115]">
                          {gpayPreview.instruments[0].data.tr}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#755A60] block">Invoice No · GSTIN</span>
                        <span className="font-mono-num text-[#241115]">
                          {gpayPreview.invoiceNo}
                          {gpayPreview.instruments[0].data.gstIn
                            ? ` · ${gpayPreview.instruments[0].data.gstIn}`
                            : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#755A60] block">GST Breakup (gstBrkUp)</span>
                        <span className="font-mono-num text-[#241115]">
                          {gpayPreview.gstBreakup.formatted}
                        </span>
                      </div>
                    </div>
                  )}

                  {gpayFallback ? (
                    <div className="rounded-xl border border-[#DCE8FC] bg-white p-4 space-y-3 text-xs">
                      <p className="text-[#241115] font-medium">{gpayFallback.message}</p>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <a
                          href={gpayFallback.deeplinkUrl}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A73E8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1557B0]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Open Google Pay App ({formatINR(totals.total)})</span>
                        </a>
                        {qrDataUrl && (
                          <button
                            type="button"
                            onClick={handleDownloadQr}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2 text-xs font-semibold text-[#241115] hover:border-[#1A73E8]"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Save UPI QR</span>
                          </button>
                        )}
                      </div>
                      {qrDataUrl && (
                        <div className="flex items-center gap-4 pt-1">
                          <img
                            src={qrDataUrl}
                            alt={`Google Pay UPI QR for ${formatINR(totals.total)}`}
                            className="h-24 w-24 rounded-lg border border-[#EFE3E3] bg-white p-1 shrink-0"
                          />
                          <div className="space-y-2 text-[#593E43]">
                            <p>
                              Scan with Google Pay on mobile for exact payable{' '}
                              <strong className="text-[#241115]">{formatINR(totals.total)}</strong> to{' '}
                              <span className="font-mono-num text-[#241115]">{merchantVpa}</span>.
                            </p>
                            <label className="flex items-start gap-2 cursor-pointer text-[#241115]">
                              <input
                                type="checkbox"
                                checked={gpayManualConfirmed}
                                onChange={(e) => {
                                  setGpayManualConfirmed(e.target.checked);
                                  setGatewayError(null);
                                }}
                                className="mt-0.5 h-4 w-4 accent-[#1A73E8]"
                              />
                              <span>
                                I have completed payment via Google Pay App / QR ({formatINR(totals.total)}).
                              </span>
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-[#593E43]">
                      Tap the pay button below to launch Google Pay Payment Request with pre-filled
                      INR order items, GST invoice details, and automatic `gpay://upi/pay` fallback.
                    </p>
                  )}
                </div>
              ) : upiMode === 'vpa' ? (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="pay-upi-id" className="block text-xs font-semibold text-[#241115] mb-1">
                      UPI ID / VPA
                    </label>
                    <input
                      id="pay-upi-id"
                      type="text"
                      value={upiId}
                      onChange={(e) => {
                        setUpiId(e.target.value);
                        clearFieldError('upiId');
                      }}
                      placeholder="yourname@okicici"
                      className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3.5 py-2.5 text-sm font-mono-num text-[#241115] focus:border-[#B91C1C] focus:outline-none"
                    />
                    {errors.upiId && (
                      <p className="mt-1 text-xs text-[#B91C1C]">{errors.upiId}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="text-[#755A60]">Popular handles:</span>
                    {['@okicici', '@oksbi', '@ybl', '@paytm'].map((handle) => (
                      <button
                        key={handle}
                        type="button"
                        onClick={() => {
                          setUpiId(buildUpiHandleSuggestion(upiId, handle));
                          clearFieldError('upiId');
                        }}
                        className="rounded-md border border-[#EFE3E3] bg-[#FDFBF9] px-2 py-1 font-mono-num text-[#241115] hover:border-[#B91C1C]"
                      >
                        {handle}
                      </button>
                    ))}
                  </div>
                  {upiAppLinks && (
                    <div className="rounded-xl border border-[#EFE3E3] bg-[#FDFBF9] p-3.5 space-y-3 text-xs">
                      <UpiQuickPayButtons
                        upiAppLinks={upiAppLinks}
                        formattedAmount={formatINR(totals.total)}
                        activeApp={launchedUpiApp}
                        onSelectApp={(app) => setLaunchedUpiApp(app)}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE3E3] pt-2.5">
                        <span className="text-[#593E43]">
                          Or open any installed UPI app:
                        </span>
                        <a
                          href={upiAppLinks.all}
                          onClick={() => setLaunchedUpiApp('UPI App')}
                          aria-label={`Pay ${formatINR(totals.total)} via any UPI app`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#B91C1C] bg-white px-3 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#B91C1C] hover:text-white transition-colors"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Pay via Any UPI App</span>
                        </a>
                      </div>
                      {launchedUpiApp && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#EFE3E3] bg-white px-3 py-2 text-[11px] text-[#593E43]">
                          <span>
                            Opening <strong className="text-[#241115]">{launchedUpiApp}</strong> with{' '}
                            <strong className="text-[#241115] tabular-nums">{formatINR(totals.total)}</strong> pre-filled for{' '}
                            <span className="font-mono-num text-[#241115]">{merchantVpa}</span>.
                          </span>
                          <button
                            type="button"
                            onClick={() => setUpiMode('qr')}
                            className="font-semibold text-[#B91C1C] hover:underline"
                          >
                            Confirm via QR / App →
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-[#EFE3E3] bg-white p-5 flex flex-col sm:flex-row items-center gap-5">
                  <div className="rounded-2xl border border-[#EFE3E3] bg-white p-3.5 shrink-0 text-center space-y-2.5 text-[#241115] shadow-sm">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span className="uppercase tracking-wider text-[#755A60]">UPI QR · Order</span>
                      <span className="rounded-md border border-[#F2C6C6] bg-[#FDF2F4] px-2 py-0.5 font-mono-num text-[#B91C1C] tabular-nums">
                        {formatINR(totals.total)}
                      </span>
                    </div>
                    <div className="mx-auto w-48 h-48 rounded-xl border border-[#F7EAEC] bg-white p-2 flex items-center justify-center">
                      {qrDataUrl ? (
                        <img
                          src={qrDataUrl}
                          alt={`UPI QR Code to pay ${formatINR(totals.total)} to ${merchantVpa}`}
                          className="h-44 w-44 rounded-lg block bg-white"
                        />
                      ) : (
                        <QrCode className="h-24 w-24 text-[#241115]" aria-hidden="true" />
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-[#F7EAEC] pt-2 text-[11px]">
                      <span className="font-mono-num font-semibold text-[#241115] truncate">
                        {merchantVpa}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            void handleCopyVpa();
                          }}
                          aria-label="Copy merchant UPI ID"
                          className="inline-flex items-center gap-1 rounded border border-[#EFE3E3] bg-[#FDFBF9] px-1.5 py-0.5 text-[10px] font-semibold text-[#241115] hover:border-[#B91C1C]"
                        >
                          {copiedVpa ? (
                            <>
                              <Check className="h-3 w-3 text-[#1E462A]" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                        {qrDataUrl && (
                          <button
                            type="button"
                            onClick={handleDownloadQr}
                            aria-label="Download UPI QR code with order amount"
                            className="inline-flex items-center gap-1 rounded border border-[#EFE3E3] bg-[#FDFBF9] px-1.5 py-0.5 text-[10px] font-semibold text-[#241115] hover:border-[#B91C1C]"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            <span>Save</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-3 text-xs flex-1 w-full">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[#241115]">
                        Scan QR to pay exact order value {formatINR(totals.total)}
                      </p>
                      <p className="text-[#593E43]">
                        Order amount (<strong className="text-[#241115] tabular-nums">{formatINR(totals.total)}</strong>) is pre-filled automatically in GPay, Paytm, or any UPI app.
                      </p>
                    </div>
                    <p className="text-[#755A60]">
                      Payee UPI ID: <strong className="font-mono-num text-[#241115]">{merchantVpa}</strong> · {merchantName}
                    </p>
                    {upiAppLinks && (
                      <div className="space-y-3 rounded-xl border border-[#EFE3E3] bg-[#FDFBF9] p-3.5">
                        <UpiQuickPayButtons
                          upiAppLinks={upiAppLinks}
                          formattedAmount={formatINR(totals.total)}
                          activeApp={launchedUpiApp}
                          onSelectApp={(app) => setLaunchedUpiApp(app)}
                        />
                        <div className="flex flex-wrap items-center gap-2 border-t border-[#EFE3E3] pt-2.5">
                          <a
                            href={upiAppLinks.all}
                            onClick={() => setLaunchedUpiApp('UPI App')}
                            aria-label={`Pay ${formatINR(totals.total)} via any UPI app`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#B91C1C] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#B91C1C] hover:bg-[#B91C1C] hover:text-white transition-colors"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Pay via Any UPI App</span>
                          </a>
                          {qrDataUrl && (
                            <button
                              type="button"
                              onClick={handleDownloadQr}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#EFE3E3] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#241115] hover:border-[#241115]"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Download QR</span>
                            </button>
                          )}
                        </div>
                        {launchedUpiApp && (
                          <p
                            role="status"
                            className="rounded-lg border border-[#EFE3E3] bg-white px-3 py-2 text-[11px] text-[#593E43]"
                          >
                            Opening <strong className="text-[#241115]">{launchedUpiApp}</strong> with{' '}
                            <strong className="text-[#241115] tabular-nums">{formatINR(totals.total)}</strong> pre-filled for{' '}
                            <span className="font-mono-num text-[#241115]">{merchantVpa}</span>. If your browser does not open the app automatically, scan the QR code and confirm below.
                          </p>
                        )}
                      </div>
                    )}
                    <label className="flex items-start gap-2 cursor-pointer text-[#241115]">
                      <input
                        type="checkbox"
                        checked={qrConfirmed}
                        onChange={(e) => {
                          setQrConfirmed(e.target.checked);
                          clearFieldError('qrConfirmed');
                        }}
                        className="mt-0.5 h-4 w-4 accent-[#B91C1C]"
                      />
                      <span>I have completed the UPI payment of {formatINR(totals.total)}.</span>
                    </label>
                    {errors.qrConfirmed && (
                      <p className="text-xs text-[#B91C1C]">{errors.qrConfirmed}</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Sub-Page 2: Card Payment (Temporarily Unavailable) */}
          {method === 'Card' && (
            <div className="space-y-4 border-t border-[#F7EAEC] pt-5">
              <div className="rounded-xl border border-[#F2C6C6] bg-[#FDF2F4] p-4 space-y-2.5 text-xs text-[#7F1D1D]">
                <p className="font-semibold text-sm text-[#241115]">
                  Credit / Debit Card is temporarily unavailable
                </p>
                <p>
                  Card checkout is undergoing maintenance right now. Please complete your order using
                  UPI / QR Pay or Cash on Delivery.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMethod('UPI');
                    setErrors({});
                    setGatewayError(null);
                  }}
                  className="rounded-lg bg-[#B91C1C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#991B1B]"
                >
                  Pay via UPI / QR Pay
                </button>
              </div>
            </div>
          )}

          {/* Sub-Page 3: Cash on Delivery */}
          {method === 'COD' && (
            <div className="space-y-4 border-t border-[#F7EAEC] pt-5">
              <h2 className="font-display text-xl font-medium text-[#241115]">
                Cash or UPI on Delivery Confirmation
              </h2>
              <div className="rounded-xl border border-[#EFE3E3] bg-[#FDFBF9] p-4 space-y-3 text-xs text-[#593E43]">
                <p>
                  Pay <strong className="text-[#241115]">{formatINR(totals.total)}</strong> via cash
                  or courier UPI QR when your parcel reaches{' '}
                  <strong className="text-[#241115]">
                    {draft.city} — {draft.pinCode}
                  </strong>
                  . No extra COD surcharge applies.
                </p>
                <label className="flex items-start gap-2 cursor-pointer text-[#241115]">
                  <input
                    type="checkbox"
                    checked={codConfirmed}
                    onChange={(e) => {
                      setCodConfirmed(e.target.checked);
                      clearFieldError('codConfirmed');
                    }}
                    className="mt-0.5 h-4 w-4 accent-[#B91C1C]"
                  />
                  <span>
                    Confirm order placement for Cash / UPI on delivery and receive email status
                    updates at {draft.email}.
                  </span>
                </label>
                {errors.codConfirmed && (
                  <p className="text-xs text-[#B91C1C]">{errors.codConfirmed}</p>
                )}
              </div>
            </div>
          )}

          {(method === 'UPI' || method === 'Card') && (
            <div className="rounded-xl border border-[#EFE3E3] bg-[#FDFBF9] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-[#241115]">
                {gatewayProvider === 'gpay' ? (
                  <GPayLogo className="h-4 w-4" />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-[#1E462A]" aria-hidden="true" />
                )}
                <span>
                  Processed via{' '}
                  <strong>
                    {gatewayProvider === 'youpi'
                      ? 'YouPI-PG (Self-Hosted UPI)'
                      : gatewayProvider === 'gpay'
                        ? 'Google Pay (tez.google.com/pay)'
                        : 'Razorpay Gateway'}
                  </strong>{' '}
                  (
                  {(gatewayProvider === 'youpi'
                    ? youpiMode
                    : gatewayProvider === 'gpay'
                      ? gpayMode
                      : gatewayMode) === 'live'
                    ? 'Live Checkout'
                    : 'Sandbox Mode · INR'}
                  )
                </span>
              </div>
              {(gatewayProvider === 'youpi'
                ? youpiSession?.paymentId
                : gatewayProvider === 'gpay'
                  ? gpayPreview?.invoiceNo
                  : activeRazorpayOrderId) && (
                <span className="font-mono-num text-[11px] text-[#755A60]">
                  {gatewayProvider === 'youpi'
                    ? 'Payment:'
                    : gatewayProvider === 'gpay'
                      ? 'Invoice:'
                      : 'Order:'}{' '}
                  {gatewayProvider === 'youpi'
                    ? youpiSession?.paymentId
                    : gatewayProvider === 'gpay'
                      ? gpayPreview?.invoiceNo
                      : activeRazorpayOrderId}
                </span>
              )}
            </div>
          )}

          {gatewayError && (
            <div
              role="alert"
              className="rounded-xl border border-[#F5C2C7] bg-[#FDF2F2] px-4 py-3 text-xs text-[#991B1B]"
            >
              {gatewayError}
            </div>
          )}

          <div className="border-t border-[#F7EAEC] pt-5 space-y-3">
            <button
              id={method === 'UPI' || method === 'Card' ? 'rzp-button1' : undefined}
              type="submit"
              disabled={isProcessing || !orderGate.allowed || !isPaymentMethodAvailable(method)}
              className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-6 py-3.5 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${
                method === 'UPI' && gatewayProvider === 'youpi'
                  ? 'bg-[#1E462A] hover:bg-[#163620]'
                  : method === 'UPI' && gatewayProvider === 'gpay'
                    ? 'bg-[#1A73E8] hover:bg-[#1557B0]'
                    : 'bg-[#B91C1C] hover:bg-[#991B1B]'
              }`}
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>
                {isProcessing
                  ? method === 'COD'
                    ? 'Confirming COD Order...'
                    : gatewayProvider === 'youpi'
                      ? 'Connecting to YouPI-PG...'
                      : gatewayProvider === 'gpay'
                        ? 'Processing Google Pay...'
                        : 'Verifying Razorpay Payment...'
                  : method === 'COD'
                    ? `Confirm & Place Order · ${formatINR(totals.total)}`
                    : gatewayProvider === 'youpi'
                      ? youpiSession &&
                        youpiSession.mode === 'live' &&
                        !['OBSERVED_SUCCESS', 'RECONCILED', 'SUCCESS', 'MANUAL_REVIEW'].includes(
                          youpiSession.status
                        ) &&
                        !youpiUtr.trim()
                        ? `Verify YouPI-PG Payment · ${formatINR(totals.total)}`
                        : `Pay ${formatINR(totals.total)} via YouPI-PG`
                      : gatewayProvider === 'gpay'
                        ? gpayManualConfirmed
                          ? `Confirm Google Pay UPI Order · ${formatINR(totals.total)}`
                          : `Pay ${formatINR(totals.total)} via Google Pay`
                        : method === 'UPI' && upiMode === 'qr'
                          ? `Confirm UPI QR Payment · ${formatINR(totals.total)}`
                          : `Pay ${formatINR(totals.total)} via Razorpay`}
              </span>
            </button>
            <p className="text-[11px] text-[#755A60] text-center">
              Protected checkout · Automated order confirmation &amp; tracking updates sent to{' '}
              <span className="text-[#241115] font-medium">{draft.email}</span>.
            </p>
          </div>
        </form>

        {/* Right: Delivery & Order Summary */}
        <aside className="lg:col-span-5 rounded-2xl border border-[#EFE3E3] bg-white p-5 sm:p-6 space-y-5">
          <div className="border-b border-[#F7EAEC] pb-4 space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
              Delivering To
            </span>
            <p className="text-sm font-semibold text-[#241115]">{draft.customerName}</p>
            <p className="text-xs text-[#593E43]">
              {draft.address}, {draft.city} — {draft.pinCode}
            </p>
            <p className="text-xs text-[#755A60]">Receipts &amp; updates: {draft.email}</p>
          </div>

          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {items.map((item) => (
              <div key={item.key} className="flex items-center gap-3 text-xs">
                <ProductArt
                  form={item.visualForm}
                  brand={item.brand}
                  surfaceTone={item.surfaceTone}
                  accentTone={item.accentTone}
                  imageUrl={item.imageUrl ?? PRODUCTS.find((p) => p.id === item.productId)?.imageUrl}
                  imageAlt={item.name}
                  className="h-12 w-12 rounded-lg shrink-0 border border-[#EFE3E3]"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-[#241115] truncate">{item.name}</p>
                  <p className="text-[#755A60] truncate">
                    {item.variantLabel} · Qty {item.quantity}
                  </p>
                </div>
                <span className="font-semibold text-[#241115] tabular-nums shrink-0">
                  {formatINR(item.price * item.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="border-t border-[#F7EAEC] pt-4 space-y-1.5 text-xs tabular-nums">
            <div className="flex justify-between text-[#755A60]">
              <span>Subtotal ({totals.itemCount} items)</span>
              <span>{formatINR(totals.subtotal)}</span>
            </div>
            {totals.mrpSavings > 0 && (
              <div className="flex justify-between text-[#2E6F40]">
                <span>MRP Savings</span>
                <span>−{formatINR(totals.mrpSavings)}</span>
              </div>
            )}
            {totals.couponDiscount > 0 && (
              <div className="flex justify-between text-[#B91C1C]">
                <span>Promo ({totals.couponCode})</span>
                <span>−{formatINR(totals.couponDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#755A60]">
              <span>Shipping</span>
              <span>{totals.shippingFee === 0 ? 'Free' : formatINR(totals.shippingFee)}</span>
            </div>
            <div className="flex justify-between border-t border-[#EFE3E3] pt-2.5 text-base font-bold text-[#241115]">
              <span>Total Payable</span>
              <span>{formatINR(totals.total)}</span>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
};
