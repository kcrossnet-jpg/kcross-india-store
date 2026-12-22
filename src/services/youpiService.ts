export type YoupiPaymentStatus =
  | 'INITIATED'
  | 'ACTIVE'
  | 'QUEUED'
  | 'PROCESSING'
  | 'OBSERVED_SUCCESS'
  | 'RECONCILED'
  | 'MANUAL_REVIEW'
  | 'SUCCESS'
  | 'FAILED'
  | 'EXPIRED'
  | 'CANCELLED';

export interface YoupiGatewayConfigResponse {
  ok: boolean;
  configured: boolean;
  mode: 'live' | 'sandbox';
  merchantIdConfigured: boolean;
  webhookConfigured: boolean;
}

export interface CreateYoupiSessionPayload {
  orderId: string;
  amountInRupees: number;
  customer?: {
    name?: string;
    email?: string;
    phoneNumber?: string;
  };
  description?: string;
  returnUrl?: string;
  method?: 'UPI' | 'MANUAL_UPI';
  metadata?: Record<string, string>;
}

export interface YoupiSessionResponse {
  ok: boolean;
  mode: 'live' | 'sandbox';
  paymentId: string;
  orderId: string;
  amount: string;
  amountPaise: string;
  currency: 'INR';
  status: YoupiPaymentStatus;
  queuePosition?: number;
  checkoutUrl: string | null;
  utr?: string;
  sandboxToken?: string;
  notice?: string;
  error?: string;
}

export interface YoupiStatusResponse {
  ok: boolean;
  mode: 'live' | 'sandbox';
  paymentId: string;
  orderId: string;
  status: YoupiPaymentStatus;
  method?: string;
  utr?: string;
  verificationLevel?: number;
  completedAt?: string | null;
  error?: string;
}

export function isSafeYoupiCheckoutUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function fetchYoupiGatewayConfig(): Promise<YoupiGatewayConfigResponse> {
  try {
    const resp = await fetch('/api/payments/youpi/config');
    if (!resp.ok) throw new Error('YouPI-PG config unavailable');
    return (await resp.json()) as YoupiGatewayConfigResponse;
  } catch {
    return {
      ok: true,
      configured: false,
      mode: 'sandbox',
      merchantIdConfigured: false,
      webhookConfigured: false,
    };
  }
}

export async function createYoupiPaymentSession(
  payload: CreateYoupiSessionPayload
): Promise<YoupiSessionResponse> {
  const resp = await fetch('/api/payments/youpi/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await resp.json().catch(() => ({}))) as YoupiSessionResponse;
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'Unable to create YouPI-PG payment session.');
  }
  return data;
}

export async function fetchYoupiPaymentStatus(
  paymentId: string
): Promise<YoupiStatusResponse> {
  const resp = await fetch(`/api/payments/youpi/sessions/${encodeURIComponent(paymentId)}`);
  const data = (await resp.json().catch(() => ({}))) as YoupiStatusResponse;
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'Unable to check YouPI-PG payment status.');
  }
  return data;
}

export async function cancelYoupiPaymentSession(
  paymentId: string
): Promise<{ ok: boolean; status: YoupiPaymentStatus }> {
  const resp = await fetch(
    `/api/payments/youpi/sessions/${encodeURIComponent(paymentId)}/cancel`,
    { method: 'POST' }
  );
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    status?: YoupiPaymentStatus;
    error?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'Unable to cancel YouPI-PG session.');
  }
  return { ok: true, status: data.status || 'CANCELLED' };
}
