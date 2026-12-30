export interface OpenWaOtpStatusResponse {
  ok: boolean;
  configured: boolean;
  hasApiKey?: boolean;
  hasValidBaseUrl?: boolean;
  appId: string;
  baseOrigin: string | null;
}

export interface OpenWaSendOtpResponse {
  ok: boolean;
  app?: string;
  phone?: string;
  channel?: 'whatsapp';
  message?: string;
  expiresIn?: number;
  messageId?: string;
  error?: string;
}

export interface OpenWaVerifyOtpResponse {
  ok: boolean;
  app?: string;
  verified: boolean;
  phone?: string;
  channel?: 'whatsapp';
  message?: string;
  verificationToken?: string;
  error?: string;
}

export async function getOpenWaOtpStatus(): Promise<OpenWaOtpStatusResponse | null> {
  try {
    const resp = await fetch('/api/auth/openwa/status', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as Partial<OpenWaOtpStatusResponse>;
    if (typeof data.ok !== 'boolean' || typeof data.configured !== 'boolean') return null;
    return {
      ok: data.ok,
      configured: data.configured,
      hasApiKey: typeof data.hasApiKey === 'boolean' ? data.hasApiKey : data.configured,
      hasValidBaseUrl:
        typeof data.hasValidBaseUrl === 'boolean' ? data.hasValidBaseUrl : Boolean(data.baseOrigin),
      appId: typeof data.appId === 'string' ? data.appId : 'kcrossindia-store',
      baseOrigin: typeof data.baseOrigin === 'string' ? data.baseOrigin : null,
    };
  } catch {
    return null;
  }
}

export async function sendOpenWaOtp(
  phone: string,
  countryDialCode = '+91'
): Promise<OpenWaSendOtpResponse> {
  try {
    const resp = await fetch('/api/auth/openwa/send-otp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ phone, countryDialCode }),
    });
    const data = (await resp.json().catch(() => ({}))) as Partial<OpenWaSendOtpResponse>;
    if (!resp.ok || !data.ok) {
      return {
        ok: false,
        error:
          typeof data.error === 'string' && data.error
            ? data.error
            : 'Unable to send WhatsApp OTP right now.',
      };
    }
    return {
      ok: true,
      app: typeof data.app === 'string' ? data.app : undefined,
      phone: data.phone,
      channel: 'whatsapp',
      message: data.message,
      expiresIn: typeof data.expiresIn === 'number' ? data.expiresIn : undefined,
      messageId: typeof data.messageId === 'string' ? data.messageId : undefined,
    };
  } catch {
    return {
      ok: false,
      error: 'Unable to reach WhatsApp OTP service right now.',
    };
  }
}

export async function verifyOpenWaOtp(
  phone: string,
  otp: string,
  countryDialCode = '+91'
): Promise<OpenWaVerifyOtpResponse> {
  try {
    const resp = await fetch('/api/auth/openwa/verify-otp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ phone, otp, countryDialCode }),
    });
    const data = (await resp.json().catch(() => ({}))) as Partial<OpenWaVerifyOtpResponse>;
    if (!resp.ok || !data.ok || !data.verified) {
      return {
        ok: false,
        verified: false,
        error:
          typeof data.error === 'string' && data.error
            ? data.error
            : 'Invalid or expired WhatsApp OTP code.',
      };
    }
    return {
      ok: true,
      app: typeof data.app === 'string' ? data.app : undefined,
      verified: true,
      phone: data.phone,
      channel: 'whatsapp',
      message: typeof data.message === 'string' ? data.message : undefined,
      verificationToken:
        typeof data.verificationToken === 'string' ? data.verificationToken : undefined,
    };
  } catch {
    return {
      ok: false,
      verified: false,
      error: 'Unable to verify WhatsApp OTP right now.',
    };
  }
}
