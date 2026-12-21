import { OrderRecord } from '../types/store';
import { buildCommerceBackendOrderPayload } from '../utils/storeLogic';

export interface CommerceBackendOrderResult {
  ok: boolean;
  synced: boolean;
  orderId: string;
  orderNumber: string;
  backendUrl?: string;
}

export async function submitOrderToCommerceBackend(
  order: OrderRecord,
  idToken?: string | null,
  customerId?: string | null
): Promise<CommerceBackendOrderResult> {
  const payload = buildCommerceBackendOrderPayload(order, customerId);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (idToken && idToken.trim()) {
      headers.Authorization = `Bearer ${idToken.trim()}`;
    }

    const response = await fetch('/api/commerce/orders', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      const data = (await response.json()) as Partial<CommerceBackendOrderResult>;
      if (data.ok) {
        return {
          ok: true,
          synced: Boolean(data.synced),
          orderId: typeof data.orderId === 'string' && data.orderId ? data.orderId : order.orderNumber,
          orderNumber: order.orderNumber,
          backendUrl: data.backendUrl,
        };
      }
    }
  } catch {
    // Fall back safely so checkout UI completes cleanly if upstream backend is unreachable
  }

  return {
    ok: true,
    synced: false,
    orderId: order.orderNumber,
    orderNumber: order.orderNumber,
  };
}
