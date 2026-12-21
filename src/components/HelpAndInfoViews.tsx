import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileDown,
  Lock,
  Mail,
  MapPin,
  PackageSearch,
  Send,
} from 'lucide-react';
import { PRODUCTS } from '../data/catalog';
import { OrderEmailNotification, OrderRecord, Product } from '../types/store';
import { triggerOrderPdfDownload } from '../utils/orderPdf';
import {
  formatINR,
  formatOrderDate,
  getNextOrderStatus,
  getOrderStageLabel,
  getOrderTimeline,
  lookupOrder,
  resolveOrderItemsWithCatalog,
  validateContactForm,
} from '../utils/storeLogic';
import { buildOrderDeliverySchedule } from '../utils/gmailMime';
import { ProductArt } from './ProductArt';
import { ProductCard } from './ProductCard';
import { SocialMediaLinks } from './SocialMediaLinks';

interface WishlistViewProps {
  wishlistIds: string[];
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
  onBrowseCatalog: () => void;
}

export const WishlistView: React.FC<WishlistViewProps> = ({
  wishlistIds,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
  onBrowseCatalog,
}) => {
  const savedProducts = PRODUCTS.filter((p) => wishlistIds.includes(p.id));

  return (
    <section className="py-10 space-y-8">
      <div className="border-b border-[#EFE3E3] pb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">Saved Edit</p>
        <h1 className="mt-1 font-display text-3xl sm:text-4xl font-medium text-[#241115]">
          Your Wishlist ({savedProducts.length})
        </h1>
      </div>

      {savedProducts.length === 0 ? (
        <div className="rounded-2xl border border-[#EFE3E3] bg-white p-8 sm:p-12 text-center space-y-3">
          <h2 className="font-display text-2xl font-medium text-[#241115]">
            No saved products yet
          </h2>
          <p className="text-sm text-[#755A60]">
            Tap the heart icon on any cleanser, fragrance, or hair tool to shortlist it here.
          </p>
          <button
            type="button"
            onClick={onBrowseCatalog}
            className="mt-2 rounded-lg bg-[#B91C1C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#991B1B]"
          >
            Explore Catalog
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {savedProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              isWishlisted={true}
              onSelect={onSelectProduct}
              onQuickAdd={onQuickAdd}
              onToggleWishlist={onToggleWishlist}
            />
          ))}
        </div>
      )}
    </section>
  );
};

interface TrackOrderViewProps {
  orders: OrderRecord[];
  initialOrderNumber?: string;
  authReady?: boolean;
  isAuthenticated?: boolean;
  authUserUid?: string | null;
  onRequireLogin?: () => void;
  onAdvanceOrderStatus?: (
    order: OrderRecord,
    nextStatus: OrderRecord['status']
  ) => Promise<OrderEmailNotification | null>;
  onTriggerStatusEmail?: (order: OrderRecord) => Promise<OrderEmailNotification | null>;
}

export const TrackOrderView: React.FC<TrackOrderViewProps> = ({
  orders,
  initialOrderNumber = '',
  authReady = true,
  isAuthenticated = true,
  authUserUid = null,
  onRequireLogin,
  onAdvanceOrderStatus,
  onTriggerStatusEmail,
}) => {
  const [query, setQuery] = useState(initialOrderNumber);
  const [searched, setSearched] = useState<string>(initialOrderNumber);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [emailBanner, setEmailBanner] = useState<string | null>(null);

  useEffect(() => {
    setQuery(initialOrderNumber);
    setSearched(initialOrderNumber);
    setEmailBanner(null);
  }, [initialOrderNumber, authUserUid, isAuthenticated]);

  if (!authReady) {
    return (
      <section className="py-10 max-w-3xl">
        <div className="rounded-2xl border border-[#EFE3E3] bg-white p-8 text-center space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
            Checking Account
          </p>
          <h1 className="font-display text-2xl font-medium text-[#241115]">
            Verifying your customer session...
          </h1>
          <p className="text-sm text-[#755A60]">
            Your private order history will load automatically once authentication completes.
          </p>
        </div>
      </section>
    );
  }

  if (!isAuthenticated) {
    return (
      <section className="py-10 max-w-3xl space-y-6">
        <div className="border-b border-[#EFE3E3] pb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
            Private Order Tracking
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-medium text-[#241115]">
            Track Your Order
          </h1>
        </div>
        <div className="rounded-2xl border border-[#EFE3E3] bg-white p-8 text-center space-y-4">
          <Lock className="h-9 w-9 text-[#B91C1C] mx-auto" aria-hidden="true" />
          <h2 className="font-display text-2xl font-medium text-[#241115]">
            Sign in to view your orders
          </h2>
          <p className="text-sm text-[#755A60] max-w-[48ch] mx-auto">
            Order history, tracking timelines, and invoices are strictly private to your signed-in account.
          </p>
          {onRequireLogin && (
            <button
              type="button"
              onClick={onRequireLogin}
              className="rounded-lg bg-[#B91C1C] px-6 py-3 text-sm font-semibold text-white hover:bg-[#991B1B]"
            >
              Sign In to View My Orders
            </button>
          )}
        </div>
      </section>
    );
  }

  const found = searched ? lookupOrder(orders, searched, authUserUid ?? undefined) : null;
  const recentOrders = orders.slice(0, 4);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setEmailBanner(null);
    setSearched(query.trim());
  };

  const handleAdvanceStatus = async (order: OrderRecord) => {
    const next = getNextOrderStatus(order.status);
    if (!next || !onAdvanceOrderStatus) return;
    setIsSendingEmail(true);
    setEmailBanner(null);
    try {
      const notif = await onAdvanceOrderStatus(order, next);
      const nextStage = getOrderStageLabel(next);
      setEmailBanner(
        notif
          ? `Order moved to ${nextStage} and status email sent to ${notif.recipientEmail}.`
          : `Order updated to ${nextStage} and status email queued for ${order.email}.`
      );
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleResendEmail = async (order: OrderRecord) => {
    if (!onTriggerStatusEmail) return;
    setIsSendingEmail(true);
    setEmailBanner(null);
    try {
      const notif = await onTriggerStatusEmail(order);
      const stage = getOrderStageLabel(order.status);
      setEmailBanner(
        notif
          ? `Automated ${stage} status email triggered for ${notif.recipientEmail}.`
          : `Status email dispatched to ${order.email}.`
      );
    } finally {
      setIsSendingEmail(false);
    }
  };

  const timeline = found ? getOrderTimeline(found) : [];
  const deliverySchedule = found ? buildOrderDeliverySchedule(found, found.status) : null;
  const nextStatus = found ? getNextOrderStatus(found.status) : null;
  const resolvedItems = found ? resolveOrderItemsWithCatalog(found.items, PRODUCTS) : [];
  const notifications = found?.emailNotifications ?? [];

  return (
    <section className="py-10 space-y-8 max-w-4xl">
      <div className="border-b border-[#EFE3E3] pb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
          Order Lookup &amp; Status Alerts
        </p>
        <h1 className="mt-1 font-display text-3xl sm:text-4xl font-medium text-[#241115]">
          Track Your Order
        </h1>
        <p className="mt-1.5 text-sm text-[#755A60]">
          View step-by-step fulfillment progress from Placed to Delivered along with automated email
          notification updates.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-wrap gap-3">
        <label htmlFor="track-order-input" className="sr-only">
          Order Number
        </label>
        <input
          id="track-order-input"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. LK-204518 or BF-104200"
          className="flex-1 min-w-[220px] rounded-lg border border-[#EFE3E3] bg-white px-4 py-3 text-sm font-mono-num uppercase text-[#241115] focus:border-[#B91C1C] focus:outline-none"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-lg bg-[#B91C1C] px-5 py-3 text-sm font-semibold text-white hover:bg-[#991B1B]"
        >
          <PackageSearch className="h-4 w-4" aria-hidden="true" />
          <span>Track Order</span>
        </button>
      </form>

      {recentOrders.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-[#755A60]">Quick Select:</span>
          {recentOrders.map((ord) => {
            const active = found?.orderNumber === ord.orderNumber;
            const stage = getOrderStageLabel(ord.status);
            return (
              <button
                key={ord.orderNumber}
                type="button"
                onClick={() => {
                  setQuery(ord.orderNumber);
                  setSearched(ord.orderNumber);
                  setEmailBanner(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono-num transition-colors ${
                  active
                    ? 'border-[#B91C1C] bg-[#FDF2F4] text-[#B91C1C] font-semibold'
                    : 'border-[#EFE3E3] bg-white text-[#241115] hover:border-[#241115]'
                }`}
              >
                <span>{ord.orderNumber}</span>
                <span className="font-sans text-[11px] text-[#755A60]">· {stage}</span>
              </button>
            );
          })}
        </div>
      )}

      {searched && !found && (
        <div className="rounded-xl border border-[#F5C2C7] bg-[#FDF2F2] p-4 text-sm text-[#842029]">
          No order found in your account for <strong className="font-mono-num">{searched}</strong>. Only orders placed under your signed-in account appear here.
        </div>
      )}

      {found && (
        <div className="space-y-6">
          {/* Header Summary Card */}
          <div className="rounded-2xl border border-[#EFE3E3] bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F7EAEC] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono-num text-lg font-bold text-[#241115]">
                    {found.orderNumber}
                  </span>
                  <span className="rounded-md border border-[#F2C6C6] bg-[#FDF2F4] px-2.5 py-0.5 text-xs font-semibold text-[#B91C1C]">
                    {getOrderStageLabel(found.status)}
                  </span>
                </div>
                <p className="text-xs text-[#755A60] mt-1">
                  Placed {formatOrderDate(found.placedAt)} · {found.estimatedDelivery}
                </p>
              </div>
              <div className="text-left sm:text-right text-xs">
                <p className="font-semibold text-[#241115]">
                  {found.paymentLabel || found.paymentMethod}
                </p>
                {found.paymentRef && (
                  <p className="font-mono-num text-[#755A60]">Ref: {found.paymentRef}</p>
                )}
                <p className="inline-flex items-center gap-1 text-[#755A60] mt-0.5">
                  <MapPin className="h-3.5 w-3.5 text-[#B91C1C]" aria-hidden="true" />
                  <span>
                    {found.city} — {found.pinCode}
                  </span>
                </p>
              </div>
            </div>

            {emailBanner && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-[#C6DFCB] bg-[#F3FAF5] px-4 py-3 text-xs text-[#1E462A]"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{emailBanner}</span>
              </div>
            )}

            {/* Horizontal 4-Stage Summary Strip */}
            <div className="grid grid-cols-4 gap-2">
              {timeline.map((step) => {
                const done = step.state !== 'upcoming';
                return (
                  <div key={step.stage} className="space-y-1.5">
                    <div
                      className={`h-1.5 rounded-full ${
                        step.state === 'completed'
                          ? 'bg-[#1E462A]'
                          : step.state === 'current'
                            ? 'bg-[#B91C1C]'
                            : 'bg-[#F7EAEC]'
                      }`}
                    />
                    <span
                      className={`block text-[11px] font-semibold ${
                        done ? 'text-[#241115]' : 'text-[#8E7379]'
                      }`}
                    >
                      {step.stage}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Detailed Vertical Timeline UI */}
            <div className="border-t border-[#F7EAEC] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="font-display text-xl font-medium text-[#241115]">
                  Order Progress Timeline
                </h2>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const filename = triggerOrderPdfDownload(found, PRODUCTS);
                      setEmailBanner(`Downloaded tax invoice PDF (${filename}).`);
                    }}
                    aria-label={`Download PDF invoice for order ${found.orderNumber}`}
                    title="Download Tax Invoice PDF"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#EFE3E3] bg-white px-3.5 py-2 text-xs font-semibold text-[#241115] hover:border-[#B91C1C] hover:text-[#B91C1C]"
                  >
                    <FileDown className="h-3.5 w-3.5 text-[#B91C1C]" aria-hidden="true" />
                    <span>Download Invoice PDF</span>
                  </button>
                  {nextStatus && onAdvanceOrderStatus && (
                    <button
                      type="button"
                      disabled={isSendingEmail}
                      onClick={() => void handleAdvanceStatus(found)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#241115] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#3B1A20] disabled:opacity-60"
                    >
                      <span>
                        {isSendingEmail
                          ? 'Updating...'
                          : `Advance to ${getOrderStageLabel(nextStatus)}`}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {onTriggerStatusEmail && (
                    <button
                      type="button"
                      disabled={isSendingEmail}
                      onClick={() => void handleResendEmail(found)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3.5 py-2 text-xs font-semibold text-[#241115] hover:border-[#B91C1C] disabled:opacity-60"
                    >
                      <Send className="h-3.5 w-3.5 text-[#B91C1C]" aria-hidden="true" />
                      <span>Send Status Email</span>
                    </button>
                  )}
                </div>
              </div>

              <ol className="space-y-0" aria-label="Order progress timeline">
                {timeline.map((step, idx) => {
                  const isLast = idx === timeline.length - 1;
                  const isCompleted = step.state === 'completed';
                  const isCurrent = step.state === 'current';

                  return (
                    <li key={step.stage} className="relative flex gap-4 pb-6 last:pb-0">
                      {!isLast && (
                        <div
                          aria-hidden="true"
                          className={`absolute left-[13px] top-7 bottom-0 w-0.5 ${
                            isCompleted ? 'bg-[#1E462A]' : 'bg-[#EFE3E3]'
                          }`}
                        />
                      )}

                      <div
                        className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                          isCompleted
                            ? 'border-[#1E462A] bg-[#1E462A] text-white'
                            : isCurrent
                              ? 'border-[#B91C1C] bg-[#FDF2F4] text-[#B91C1C]'
                              : 'border-[#EFE3E3] bg-white text-[#8E7379]'
                        }`}
                      >
                        {isCompleted ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : isCurrent ? (
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <span>{idx + 1}</span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 pt-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-sm font-semibold ${
                                step.state === 'upcoming' ? 'text-[#8E7379]' : 'text-[#241115]'
                              }`}
                            >
                              {step.stage}
                            </span>
                            {isCurrent && (
                              <span className="rounded-md bg-[#FDF2F4] px-2 py-0.5 text-[10px] font-semibold text-[#B91C1C]">
                                Active Milestone
                              </span>
                            )}
                          </div>
                          {step.timestamp && (
                            <span className="font-mono-num text-[11px] text-[#755A60]">
                              {formatOrderDate(step.timestamp)} ·{' '}
                              {new Date(step.timestamp).toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[#593E43] leading-relaxed">
                          {step.description}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>

          {/* Automated Order Status Emails Card */}
          <div className="rounded-2xl border border-[#EFE3E3] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F7EAEC] pb-3.5">
              <div className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
                <h2 className="font-display text-xl font-medium text-[#241115]">
                  Automated Order Status Emails
                </h2>
              </div>
              <span className="text-xs text-[#755A60]">
                Notification Email: <strong className="text-[#241115]">{found.email}</strong>
              </span>
            </div>

            {deliverySchedule && (
              <div className="rounded-xl border border-[#EFE3E3] bg-[#FDFBF9] p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="text-[#755A60] block">Scheduled Delivery Window</span>
                  <p className="font-semibold text-[#241115] mt-0.5">
                    {deliverySchedule.estimatedDeliveryWindow}
                  </p>
                </div>
                <span className="text-[11px] text-[#593E43]">
                  {deliverySchedule.dispatchCutoffLabel}
                </span>
              </div>
            )}

            {notifications.length === 0 ? (
              <div className="rounded-xl border border-[#EFE3E3] bg-[#FDFBF9] p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#593E43]">
                <span>
                  Status emails dispatch automatically on placement and every stage update (
                  <strong>Placed</strong>, <strong>Processing</strong>, <strong>Shipped</strong>,{' '}
                  <strong>Delivered</strong>).
                </span>
                {onTriggerStatusEmail && (
                  <button
                    type="button"
                    disabled={isSendingEmail}
                    onClick={() => void handleResendEmail(found)}
                    className="rounded-lg border border-[#241115] bg-white px-3 py-1.5 font-semibold text-[#241115] hover:bg-[#241115] hover:text-white transition-colors"
                  >
                    Trigger {getOrderStageLabel(found.status)} Email
                  </button>
                )}
              </div>
            ) : (
              <ul className="space-y-2.5">
                {notifications.map((notif) => (
                  <li
                    key={notif.id}
                    className="rounded-xl border border-[#C6DFCB] bg-[#F3FAF5] p-3.5 flex flex-wrap items-start justify-between gap-3 text-xs"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <Mail className="h-4 w-4 text-[#1E462A] shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-[#241115]">{notif.subject}</p>
                          <span className="rounded border border-[#C6DFCB] bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#1E462A]">
                            {notif.deliveryChannel}
                          </span>
                        </div>
                        <p className="text-[#2D5A3B]">{notif.previewText}</p>
                        <p className="text-[11px] text-[#593E43]">
                          To: {notif.recipientEmail} · Stage: <strong>{notif.stage}</strong>
                        </p>
                      </div>
                    </div>
                    <span className="font-mono-num text-[11px] text-[#1E462A] shrink-0">
                      {new Date(notif.sentAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Items with Thumbnails */}
          <div className="rounded-2xl border border-[#EFE3E3] bg-white p-6 space-y-4">
            <h2 className="font-display text-xl font-medium text-[#241115]">
              Items in Order ({resolvedItems.reduce((s, it) => s + (it.quantity || 1), 0)})
            </h2>
            <ul className="space-y-2.5">
              {resolvedItems.map((item) => (
                <li
                  key={item.key}
                  className="flex items-center gap-3 rounded-xl border border-[#F7EAEC] bg-[#FDFBF9] p-3 text-sm"
                >
                  <ProductArt
                    form={item.visualForm}
                    brand={item.brand}
                    surfaceTone={item.surfaceTone}
                    accentTone={item.accentTone}
                    imageUrl={item.imageUrl}
                    imageAlt={item.name}
                    className="h-14 w-14 rounded-lg border border-[#EFE3E3] shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#755A60]">
                      {item.brand}
                    </p>
                    <p className="font-semibold text-[#241115] truncate">{item.name}</p>
                    <p className="text-xs text-[#755A60]">
                      {item.variantLabel} × {item.quantity}
                    </p>
                  </div>
                  <span className="font-semibold text-[#241115] tabular-nums shrink-0">
                    {formatINR(item.price * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex justify-between border-t border-[#EFE3E3] pt-3.5 text-base font-bold text-[#241115] tabular-nums">
              <span>Order Total</span>
              <span>{formatINR(found.total)}</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export const ContactView: React.FC = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('Order & Shipping');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = validateContactForm({ name, email, topic, message });
    setErrors(val);
    if (Object.keys(val).length > 0) return;

    setSubmittedRef(`TKT-${Math.floor(10000 + Math.random() * 90000)}`);
    setName('');
    setEmail('');
    setMessage('');
  };

  return (
    <section className="py-10 space-y-8 max-w-2xl">
      <div className="border-b border-[#EFE3E3] pb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
          Customer Care
        </p>
        <h1 className="mt-1 font-display text-3xl sm:text-4xl font-medium text-[#241115]">
          Contact Us &amp; Help Centre
        </h1>
        <p className="mt-1.5 text-sm text-[#755A60]">
          Reach our beauty advisors at{' '}
          <a
            href="mailto:kcross.net@gmail.com"
            className="font-semibold text-[#241115] hover:text-[#B91C1C] transition-colors"
          >
            kcross.net@gmail.com
          </a>{' '}
          (Mon–Sun, 10 AM – 8 PM).
        </p>
        <div className="mt-4">
          <SocialMediaLinks variant="labeled" />
        </div>
      </div>

      {submittedRef && (
        <div
          role="status"
          className="rounded-xl border border-[#C6DFCB] bg-[#F3FAF5] p-4 text-sm text-[#1E462A]"
        >
          Message received. Support reference <strong className="font-mono-num">{submittedRef}</strong>{' '}
          — our care team will reply within 24 working hours.
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-2xl border border-[#EFE3E3] bg-white p-6 space-y-4"
      >
        <div>
          <label htmlFor="contact-name" className="block text-xs font-semibold text-[#241115] mb-1">
            Name
          </label>
          <input
            id="contact-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3.5 py-2.5 text-sm focus:border-[#B91C1C] focus:outline-none"
          />
          {errors.name && <p className="mt-1 text-xs text-[#B91C1C]">{errors.name}</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="contact-email" className="block text-xs font-semibold text-[#241115] mb-1">
              Email
            </label>
            <input
              id="contact-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3.5 py-2.5 text-sm focus:border-[#B91C1C] focus:outline-none"
            />
            {errors.email && <p className="mt-1 text-xs text-[#B91C1C]">{errors.email}</p>}
          </div>

          <div>
            <label htmlFor="contact-topic" className="block text-xs font-semibold text-[#241115] mb-1">
              Topic
            </label>
            <select
              id="contact-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3.5 py-2.5 text-sm focus:border-[#B91C1C] focus:outline-none"
            >
              <option>Order &amp; Shipping</option>
              <option>Returns &amp; Refunds</option>
              <option>Product &amp; Routine Advice</option>
              <option>Studio Appointment</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="contact-message" className="block text-xs font-semibold text-[#241115] mb-1">
            Message
          </label>
          <textarea
            id="contact-message"
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Include your order ID or product question..."
            className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3.5 py-2.5 text-sm focus:border-[#B91C1C] focus:outline-none"
          />
          {errors.message && <p className="mt-1 text-xs text-[#B91C1C]">{errors.message}</p>}
        </div>

        <button
          type="submit"
          className="rounded-lg bg-[#B91C1C] px-6 py-3 text-sm font-semibold text-white hover:bg-[#991B1B]"
        >
          Send Message
        </button>
      </form>
    </section>
  );
};

export const FaqView: React.FC = () => {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const faqs = [
    {
      q: 'Are all products sold on kcross india store 100% authentic?',
      a: 'Yes. Every item is sourced directly from authorized brand houses and official Indian distributors—never grey-market resellers.',
    },
    {
      q: 'How does Cash on Delivery (COD) and free shipping work?',
      a: 'Orders of ₹999 or more qualify for free pan-India shipping. Below ₹999, a flat ₹99 delivery fee applies. You can pay via UPI, Card, or Cash on Delivery.',
    },
    {
      q: 'Can I redeem kcross india store Gift Cards at physical stores?',
      a: 'Yes, digital and physical kcross india store Gift Cards work seamlessly both online at checkout and across all flagship studios in Mumbai, Delhi, Bengaluru, and Hyderabad.',
    },
    {
      q: 'Are in-store beauty services really complimentary?',
      a: 'Skin & Barrier Analysis, Express Shade Matching, and Luxury Fragrance Layering are complimentary. Salon Bond Consultations carry a ₹499 fee that is 100% redeemable against any same-day product purchase.',
    },
  ];

  return (
    <section className="py-10 space-y-6 max-w-3xl">
      <div className="border-b border-[#EFE3E3] pb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">Help</p>
        <h1 className="mt-1 font-display text-3xl sm:text-4xl font-medium text-[#241115]">
          Frequently Asked Questions
        </h1>
      </div>

      <div className="space-y-3">
        {faqs.map((item, idx) => {
          const open = openIdx === idx;
          return (
            <div
              key={item.q}
              className="rounded-xl border border-[#EFE3E3] bg-white overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenIdx(open ? null : idx)}
                className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left font-semibold text-sm text-[#241115]"
              >
                <span>{item.q}</span>
                <ChevronDown
                  className={`h-4 w-4 text-[#755A60] shrink-0 transition-transform ${
                    open ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {open && (
                <div className="px-5 pb-4 text-sm text-[#593E43] leading-relaxed border-t border-[#F7EAEC] pt-3">
                  {item.a}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};

export const EditorialPolicyView: React.FC<{
  mode: 'returns' | 'shipping' | 'our-story' | 'ingredients';
}> = ({ mode }) => {
  const copy = {
    returns: {
      eyebrow: 'Policy',
      title: 'Returns & Cancellation Policy',
      paragraphs: [
        'Changed your mind or received a damaged parcel? Unopened, sealed products with original packaging can be returned within 30 days of delivery with complimentary doorstep pickup.',
        'Orders may be cancelled prior to dispatch from your Track Order view or by emailing kcross.net@gmail.com.',
      ],
      bullets: [
        'Unopened skincare, haircare, fragrance & sealed appliances eligible within 30 days.',
        'Refunds process to original UPI/Card within 5–7 business days (bank transfer for COD).',
        'For hygiene safety, opened makeup, unsealed fragrances, and used serums cannot be returned unless defective.',
      ],
    },
    shipping: {
      eyebrow: 'Policy',
      title: 'Pan-India Shipping',
      paragraphs: [
        'All orders placed before 3:00 PM IST are packed in temperature-safe cushioning and dispatched within one business day from our Mumbai & Delhi fulfillment hubs.',
      ],
      bullets: [
        'Metro cities (Mumbai, Delhi NCR, Bengaluru, Hyderabad, Pune, Chennai): 2–3 business days.',
        'Rest of India: 4–7 business days via insured courier partners.',
        'Free shipping on all orders over ₹999; flat ₹99 fee below ₹999.',
      ],
    },
    'our-story': {
      eyebrow: 'Company',
      title: 'Our Story',
      paragraphs: [
        'kcross india store brings together over two decades of Indian beauty retail heritage with kcrossindia.store’s everyday minimalist routine philosophy.',
        'From French pharmacy micellar staples and patented hair bond science to luxury millésime perfumery and complimentary in-store shade trials, we make authentic beauty effortless.',
      ],
      bullets: [
        'Direct partnerships with global luxury, K-beauty, derm, and Indian artist brands.',
        '5 physical retail studios offering complimentary consultations.',
        'Transparent pricing, batch verification, and responsive human care.',
      ],
    },
    ingredients: {
      eyebrow: 'Standards',
      title: 'Ingredient Transparency',
      paragraphs: [
        'Every product card and detail module highlights key actives alongside full usage guidance so you can build routines without guesswork.',
      ],
      bullets: [
        'Full key-active disclosure across derm cleansers, essences, and hair bond treatments.',
        'Dedicated sensitive-skin and fragrance-free options (CeraVe, Cetaphil, Bioderma, Lumé).',
        'Cruelty-free standards prioritized across our curated house edits.',
      ],
    },
  }[mode];

  return (
    <section className="py-10 space-y-6 max-w-3xl">
      <div className="border-b border-[#EFE3E3] pb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
          {copy.eyebrow}
        </p>
        <h1 className="mt-1 font-display text-3xl sm:text-4xl font-medium text-[#241115]">
          {copy.title}
        </h1>
      </div>

      <div className="space-y-4 text-sm text-[#593E43] leading-relaxed">
        {copy.paragraphs.map((p) => (
          <p key={p}>{p}</p>
        ))}
        <ul className="space-y-2.5 pt-2">
          {copy.bullets.map((b) => (
            <li key={b} className="flex items-start gap-2.5 text-[#241115]">
              <Check className="h-4 w-4 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{b}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};
