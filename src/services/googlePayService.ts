import type { GooglePayGatewayConfigResponse } from '../types/store';

export async function fetchGooglePayGatewayConfig(): Promise<GooglePayGatewayConfigResponse> {
  try {
    const resp = await fetch('/api/payments/gpay/config');
    if (!resp.ok) {
      return {
        ok: false,
        supportedMethod: 'https://tez.google.com/pay',
        merchantVpa: 'kcross.net@axl',
        merchantName: 'kcross india store',
        mcc: '5977',
        gstIn: '29ABCDE1234F2Z5',
        gstRatePercent: 18,
        currency: 'INR',
        mode: 'sandbox',
      };
    }
    return (await resp.json()) as GooglePayGatewayConfigResponse;
  } catch {
    return {
      ok: false,
      supportedMethod: 'https://tez.google.com/pay',
      merchantVpa: 'kcross.net@axl',
      merchantName: 'kcross india store',
      mcc: '5977',
      gstIn: '29ABCDE1234F2Z5',
      gstRatePercent: 18,
      currency: 'INR',
      mode: 'sandbox',
    };
  }
}
