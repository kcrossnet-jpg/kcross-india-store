import { OrderRecord, OrderTimelineStage, Product } from '../types/store';
import { getOrderPdfFilename } from './orderPdf';
import {
  formatINR,
  formatOrderDate,
  getOrderStageLabel,
  ORDER_TIMELINE_STEPS,
  resolveOrderItemsWithCatalog,
  validateEmail,
} from './storeLogic';

export const DEFAULT_STORE_FROM_EMAIL = 'orders@kcrossindia.store';
export const DEFAULT_STORE_REPLY_TO_EMAIL = 'kcross.net@gmail.com';

export interface OrderDeliveryMilestone {
  stage: OrderTimelineStage;
  status: OrderRecord['status'];
  state: 'completed' | 'current' | 'upcoming';
  scheduleWindow: string;
  detail: string;
}

export interface OrderDeliveryScheduleSummary {
  orderDateLabel: string;
  dispatchCutoffLabel: string;
  estimatedDeliveryWindow: string;
  shippingHub: string;
  milestones: OrderDeliveryMilestone[];
}

export interface OrderGmailTemplate {
  fromEmail: string;
  replyToEmail: string;
  toEmail: string;
  subject: string;
  bodyText: string;
  suggestedFilename: string;
  schedule: OrderDeliveryScheduleSummary;
}

const IST_DAY_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const IST_SHORT_DAY_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: '2-digit',
  month: 'short',
});

const IST_TIME_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

function formatIstDateTime(ms: number): string {
  const date = new Date(ms);
  return `${IST_DAY_FORMATTER.format(date)} · ${IST_TIME_FORMATTER.format(date)} IST`;
}

export function buildOrderDeliverySchedule(
  order: OrderRecord,
  targetStatus: OrderRecord['status'] = order.status
): OrderDeliveryScheduleSummary {
  const parsedPlacedMs = new Date(order.placedAt).getTime();
  const hasValidPlaced = Number.isFinite(parsedPlacedMs);
  const currentIdx = Math.max(
    0,
    ORDER_TIMELINE_STEPS.findIndex((s) => s.status === targetStatus)
  );
  const destinationLabel =
    [order.city, order.pinCode].filter(Boolean).join(' — ') || 'your delivery address';

  const orderDateLabel = hasValidPlaced
    ? formatIstDateTime(parsedPlacedMs)
    : formatOrderDate(order.placedAt);

  const dayMs = 24 * 3600 * 1000;
  const dispatchMs = hasValidPlaced ? parsedPlacedMs + dayMs : null;
  const earliestDeliveryMs = hasValidPlaced ? parsedPlacedMs + 2 * dayMs : null;
  const latestDeliveryMs = hasValidPlaced ? parsedPlacedMs + 4 * dayMs : null;

  const dispatchCutoffLabel = dispatchMs
    ? `By ${IST_SHORT_DAY_FORMATTER.format(new Date(dispatchMs))} (3:00 PM IST hub cutoff)`
    : 'Within 24 hours (3:00 PM IST hub cutoff)';

  const deliveredEvent = order.statusHistory?.find((ev) => ev.status === 'Delivered');
  const deliveredMs = deliveredEvent ? new Date(deliveredEvent.timestamp).getTime() : NaN;

  let estimatedDeliveryWindow = order.estimatedDelivery?.trim() || '2–4 working days';
  if (targetStatus === 'Delivered' && Number.isFinite(deliveredMs)) {
    estimatedDeliveryWindow = `Delivered on ${formatIstDateTime(deliveredMs)}`;
  } else if (earliestDeliveryMs && latestDeliveryMs) {
    estimatedDeliveryWindow = `${IST_SHORT_DAY_FORMATTER.format(
      new Date(earliestDeliveryMs)
    )} – ${IST_DAY_FORMATTER.format(new Date(latestDeliveryMs))} (10:00 AM – 7:00 PM IST)`;
  }

  const milestones: OrderDeliveryMilestone[] = ORDER_TIMELINE_STEPS.map((step, idx) => {
    const recorded = order.statusHistory?.find((ev) => ev.status === step.status);
    const recordedMs = recorded ? new Date(recorded.timestamp).getTime() : NaN;

    let state: 'completed' | 'current' | 'upcoming' = 'upcoming';
    if (idx < currentIdx || (idx === currentIdx && step.status === 'Delivered')) {
      state = 'completed';
    } else if (idx === currentIdx) {
      state = 'current';
    }

    let scheduleWindow = '';
    if (Number.isFinite(recordedMs) && idx <= currentIdx) {
      scheduleWindow = formatIstDateTime(recordedMs);
    } else if (idx === 0) {
      scheduleWindow = orderDateLabel;
    } else if (idx === 1) {
      scheduleWindow = hasValidPlaced
        ? `Expected ${formatIstDateTime(parsedPlacedMs + 4 * 3600 * 1000)}`
        : 'Within 4–12 hours of order';
    } else if (idx === 2) {
      scheduleWindow = dispatchCutoffLabel;
    } else {
      scheduleWindow = estimatedDeliveryWindow;
    }

    let detail = step.description;
    if (step.status === 'Delivered') {
      detail = `Doorstep delivery to ${destinationLabel}`;
    } else if (step.status === 'In Transit') {
      detail = `Insured courier dispatch to ${order.city || 'destination city'}`;
    }

    return {
      stage: step.stage,
      status: step.status,
      state,
      scheduleWindow,
      detail,
    };
  });

  return {
    orderDateLabel,
    dispatchCutoffLabel,
    estimatedDeliveryWindow,
    shippingHub: 'Mumbai & Delhi Fulfillment Hubs (Pan-India Insured)',
    milestones,
  };
}

export interface GmailComposeInput {
  fromEmail?: string;
  replyToEmail?: string;
  toEmail: string;
  subject: string;
  bodyText: string;
}

export interface GmailMimeAttachment {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
}

export interface BuiltGmailMimeMessage {
  mimeText: string;
  rawBase64Url: string;
  attachmentSizeBytes: number;
}

export function sanitizeEmailHeaderValue(value: string): string {
  return (value || '')
    .replace(/[\r\n\0]/g, ' ')
    .replace(/[\x00-\x1F\x7F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeAttachmentFilename(filename: string): string {
  const clean = sanitizeEmailHeaderValue(filename)
    .replace(/["\\/;]/g, '_')
    .trim();
  return clean || 'kcross-order-receipt.pdf';
}

export function encodeBytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function encodeBytesToBase64Url(bytes: Uint8Array): string {
  return encodeBytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function wrapBase6476(b64: string): string {
  if (!b64) return '';
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += 76) {
    lines.push(b64.slice(i, i + 76));
  }
  return lines.join('\r\n');
}

export function formatRfc2047Subject(subject: string): string {
  const clean = sanitizeEmailHeaderValue(subject);
  if (!clean) return '';
  if (/^[\x20-\x7E]+$/.test(clean)) {
    return clean;
  }
  const utf8 = new TextEncoder().encode(clean);
  return `=?UTF-8?B?${encodeBytesToBase64(utf8)}?=`;
}

export function validateGmailComposeInput(input: GmailComposeInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const fromEmail = sanitizeEmailHeaderValue(input.fromEmail || '');
  const replyToEmail = sanitizeEmailHeaderValue(input.replyToEmail || '');
  const toEmail = sanitizeEmailHeaderValue(input.toEmail || '');
  const subject = sanitizeEmailHeaderValue(input.subject || '');
  const bodyText = (input.bodyText || '').trim();

  if (!toEmail || !validateEmail(toEmail) || toEmail.length > 160) {
    errors.toEmail = 'Enter a valid recipient customer email address.';
  }
  if (fromEmail && (!validateEmail(fromEmail) || fromEmail.length > 160)) {
    errors.fromEmail = 'Enter a valid From email address (or leave blank to use your signed-in Gmail).';
  }
  if (replyToEmail && (!validateEmail(replyToEmail) || replyToEmail.length > 160)) {
    errors.replyToEmail = 'Enter a valid Reply-To email address (or leave blank).';
  }
  if (!subject) {
    errors.subject = 'Enter an email subject line.';
  } else if (subject.length > 200) {
    errors.subject = 'Keep the email subject under 200 characters.';
  }
  if (!bodyText) {
    errors.bodyText = 'Enter the order message body.';
  } else if (bodyText.length > 20000) {
    errors.bodyText = 'Keep the email message under 20,000 characters.';
  }

  return errors;
}

export function buildOrderGmailTemplate(
  order: OrderRecord,
  options?: {
    fromEmail?: string;
    replyToEmail?: string;
    targetStatus?: OrderRecord['status'];
    catalog?: Product[];
  }
): OrderGmailTemplate {
  const status = options?.targetStatus ?? order.status;
  const stage = getOrderStageLabel(status);
  const resolvedItems = resolveOrderItemsWithCatalog(order.items, options?.catalog ?? []);
  const schedule = buildOrderDeliverySchedule(order, status);
  const customerName = sanitizeEmailHeaderValue(order.customerName || 'Customer') || 'Customer';
  const toEmail = sanitizeEmailHeaderValue(order.email || '');
  const fromEmail = sanitizeEmailHeaderValue(
    options?.fromEmail ?? DEFAULT_STORE_FROM_EMAIL
  );
  const replyToEmail = sanitizeEmailHeaderValue(
    options?.replyToEmail ?? DEFAULT_STORE_REPLY_TO_EMAIL
  );

  const subject = `kcross india store · Order #${order.orderNumber} (${stage}) & Delivery Schedule — ${formatINR(order.total)}`;

  const itemLines = resolvedItems.map((item, index) => {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const lineAmount = (Number(item.price) || 0) * qty;
    const pricePart = lineAmount > 0 ? ` — ${formatINR(lineAmount)}` : '';
    return `${index + 1}. ${item.brand} ${item.name} (${item.variantLabel}) x ${qty}${pricePart}`;
  });

  const scheduleLines = schedule.milestones.map((m, idx) => {
    const marker = m.state === 'completed' ? '[DONE]' : m.state === 'current' ? '[ACTIVE]' : '[SCHEDULED]';
    return `${idx + 1}. ${marker} ${m.stage}: ${m.scheduleWindow} — ${m.detail}`;
  });

  const addressParts = [
    order.address,
    [order.city, order.pinCode].filter(Boolean).join(' - '),
  ]
    .filter(Boolean)
    .join(', ');

  const lines: string[] = [
    `Hello ${customerName},`,
    '',
    `Thank you for shopping with kcross india store (kcrossindia.store). Here is your website order #${order.orderNumber} summary and delivery schedule:`,
    '',
    'Order Summary:',
    `Order Number: ${order.orderNumber}`,
    `Order Date: ${formatOrderDate(order.placedAt)}`,
    `Order Stage: ${stage} (${status})`,
    `Payment: ${order.paymentLabel || order.paymentMethod}${
      order.razorpayPaymentId || order.paymentRef
        ? ` · Ref: ${order.razorpayPaymentId || order.paymentRef}`
        : ''
    }`,
    '',
    'Delivery Schedule:',
    `Estimated Delivery Window: ${schedule.estimatedDeliveryWindow}`,
    `Dispatch Schedule: ${schedule.dispatchCutoffLabel}`,
    `Fulfillment Hub: ${schedule.shippingHub}`,
    ...scheduleLines,
    '',
    'Items Ordered:',
    ...(itemLines.length > 0 ? itemLines : ['1. Website Order Items']),
    '',
    `Subtotal: ${formatINR(order.subtotal)}`,
    ...(order.couponDiscount > 0
      ? [
          `Promo Discount${order.couponCode ? ` (${order.couponCode})` : ''}: -${formatINR(
            order.couponDiscount
          )}`,
        ]
      : []),
    `Shipping: ${order.shippingFee === 0 ? 'FREE' : formatINR(order.shippingFee)}`,
    `${order.paymentMethod === 'COD' ? 'Payable on Delivery' : 'Total Paid'}: ${formatINR(
      order.total
    )}`,
    '',
    `Delivery Address: ${addressParts || 'Saved on account'}`,
    '',
    'If you have any questions about your order or delivery schedule, simply reply to this email or write to kcross.net@gmail.com.',
    '',
    'Warm regards,',
    'kcross india store',
    'https://kcrossindia.store',
  ];

  return {
    fromEmail,
    replyToEmail,
    toEmail,
    subject,
    bodyText: lines.join('\n'),
    suggestedFilename: getOrderPdfFilename(order.orderNumber),
    schedule,
  };
}

export function buildRawGmailMimeMessage(params: {
  fromEmail?: string;
  replyToEmail?: string;
  toEmail: string;
  subject: string;
  bodyText: string;
  attachment?: GmailMimeAttachment;
}): BuiltGmailMimeMessage {
  const fromEmail = sanitizeEmailHeaderValue(params.fromEmail || '');
  const replyToEmail = sanitizeEmailHeaderValue(params.replyToEmail || '');
  const toEmail = sanitizeEmailHeaderValue(params.toEmail || '');
  const subject = sanitizeEmailHeaderValue(params.subject || '');

  if (!toEmail || !validateEmail(toEmail)) {
    throw new Error('Valid recipient email address is required.');
  }
  if (fromEmail && !validateEmail(fromEmail)) {
    throw new Error('Valid From email address is required.');
  }
  if (replyToEmail && !validateEmail(replyToEmail)) {
    throw new Error('Valid Reply-To email address is required.');
  }
  if (!subject) {
    throw new Error('Email subject is required.');
  }

  const normalizedBody = (params.bodyText || '').replace(/\r?\n/g, '\r\n');
  const bodyBytes = new TextEncoder().encode(normalizedBody);
  const encodedBody = wrapBase6476(encodeBytesToBase64(bodyBytes));

  const headers: string[] = [];
  if (fromEmail) {
    headers.push(`From: ${fromEmail}`);
  }
  if (replyToEmail) {
    headers.push(`Reply-To: ${replyToEmail}`);
  }
  headers.push(`To: ${toEmail}`);
  headers.push(`Subject: ${formatRfc2047Subject(subject)}`);
  headers.push('MIME-Version: 1.0');

  let mimeText = '';
  let attachmentSizeBytes = 0;

  if (params.attachment) {
    const boundary = `kcross_mime_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 10)}`;
    const cleanFilename = sanitizeAttachmentFilename(params.attachment.filename);
    const cleanContentType =
      sanitizeEmailHeaderValue(params.attachment.contentType) || 'application/pdf';
    const encodedAttachment = wrapBase6476(encodeBytesToBase64(params.attachment.bytes));
    attachmentSizeBytes = params.attachment.bytes.byteLength;

    headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);

    mimeText = [
      ...headers,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      encodedBody,
      '',
      `--${boundary}`,
      `Content-Type: ${cleanContentType}; name="${cleanFilename}"`,
      `Content-Disposition: attachment; filename="${cleanFilename}"`,
      'Content-Transfer-Encoding: base64',
      '',
      encodedAttachment,
      '',
      `--${boundary}--`,
      '',
    ].join('\r\n');
  } else {
    headers.push('Content-Type: text/plain; charset="UTF-8"');
    headers.push('Content-Transfer-Encoding: base64');

    mimeText = [...headers, '', encodedBody, ''].join('\r\n');
  }

  const rawBytes = new TextEncoder().encode(mimeText);
  return {
    mimeText,
    rawBase64Url: encodeBytesToBase64Url(rawBytes),
    attachmentSizeBytes,
  };
}
