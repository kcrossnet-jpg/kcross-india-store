import {
  RazorpayCreateOrderResponse,
  RazorpayGatewayConfigResponse,
  RazorpayOrderPayload,
  RazorpayVerifyResponse,
} from '../types/store';

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => {
      open: () => void;
      on: (event: string, cb: (resp: { error?: { description?: string; reason?: string } }) => void) => void;
    };
  }
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: 'INR';
  name: string;
  description: string;
  image?: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
    method?: 'upi' | 'card';
    vpa?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string;
  };
  modal?: {
    ondismiss?: () => void;
  };
  handler: (response: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }) => void;
}

const CHECKOUT_SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

export function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout requires a browser environment.'));
  }
  if (window.Razorpay) {
    return Promise.resolve();
  }
  const existing = document.querySelector<HTMLScriptElement>(
    `script[src="${CHECKOUT_SCRIPT_SRC}"]`
  );
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Unable to load Razorpay Checkout script.')),
        { once: true }
      );
    });
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = CHECKOUT_SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Unable to load Razorpay Checkout script.'));
    document.head.appendChild(script);
  });
}

export async function fetchRazorpayGatewayConfig(): Promise<RazorpayGatewayConfigResponse> {
  try {
    const resp = await fetch('/api/payments/razorpay/config');
    if (!resp.ok) {
      return {
        ok: false,
        configured: false,
        mode: 'sandbox',
        currency: 'INR',
        merchantVpa: 'kcross.net@axl',
        merchantName: 'kcross india store',
      };
    }
    return (await resp.json()) as RazorpayGatewayConfigResponse;
  } catch {
    return {
      ok: false,
      configured: false,
      mode: 'sandbox',
      currency: 'INR',
      merchantVpa: 'kcross.net@axl',
      merchantName: 'kcross india store',
    };
  }
}

export async function createRazorpayServerOrder(params: {
  amountInRupees: number;
  receipt: string;
  customerName: string;
  email: string;
  method: 'UPI' | 'Card';
  channel?: 'standard' | 'upi_qr';
  notes?: Record<string, string>;
}): Promise<RazorpayCreateOrderResponse> {
  const resp = await fetch('/api/payments/razorpay/order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as Partial<RazorpayCreateOrderResponse> & {
    error?: string;
  };
  if (!resp.ok || !data.ok || !data.order) {
    throw new Error(data.error || 'Unable to create Razorpay payment order right now.');
  }
  return data as RazorpayCreateOrderResponse;
}

export async function verifyRazorpayPaymentOnServer(params: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  mode: 'live' | 'sandbox';
}): Promise<RazorpayVerifyResponse> {
  const resp = await fetch('/api/payments/razorpay/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as Partial<RazorpayVerifyResponse> & {
    error?: string;
  };
  if (!resp.ok || !data.verified) {
    throw new Error(data.error || 'Payment signature verification failed.');
  }
  return data as RazorpayVerifyResponse;
}

export async function openLiveRazorpayCheckout(params: {
  keyId: string;
  order: RazorpayOrderPayload;
  customerName: string;
  email: string;
  contact?: string;
  preferredMethod?: 'upi' | 'card';
  upiVpa?: string;
  address?: string;
  description: string;
}): Promise<{
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}> {
  await loadRazorpayCheckoutScript();
  const RazorpayCtor = window.Razorpay;
  if (!RazorpayCtor) {
    throw new Error('Razorpay Checkout failed to initialize.');
  }

  const logoUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/assets/aistudio/Kcross_India_Maroon_Stamp_Logo_3f400be3.png`
      : undefined;

  return new Promise((resolve, reject) => {
    let settled = false;
    const instance = new RazorpayCtor({
      key: params.keyId,
      amount: params.order.amount,
      currency: params.order.currency,
      name: 'kcross india store',
      description: params.description,
      ...(logoUrl ? { image: logoUrl } : {}),
      order_id: params.order.id,
      prefill: {
        name: params.customerName,
        email: params.email,
        ...(params.contact ? { contact: params.contact } : {}),
        ...(params.preferredMethod ? { method: params.preferredMethod } : {}),
        ...(params.upiVpa ? { vpa: params.upiVpa } : {}),
      },
      notes: {
        ...params.order.notes,
        ...(params.address ? { address: params.address.slice(0, 200) } : {}),
      },
      theme: {
        color: '#B91C1C',
      },
      modal: {
        ondismiss: () => {
          if (!settled) {
            settled = true;
            reject(new Error('Payment checkout was cancelled before completion.'));
          }
        },
      },
      handler: (response) => {
        if (!settled) {
          settled = true;
          resolve(response);
        }
      },
    });

    instance.on('payment.failed', (failureResp) => {
      if (!settled) {
        settled = true;
        reject(
          new Error(
            failureResp?.error?.description || 'Payment authorization declined by your bank or UPI app.'
          )
        );
      }
    });

    instance.open();
  });
}
