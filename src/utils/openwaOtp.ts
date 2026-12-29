import {
  isSafeHttpsWebhookUrl,
  normalizePhoneNumberWithCountry,
  sanitizeConfiguredApiKey,
} from './storeLogic.ts';

export const DEFAULT_OPENWA_BASE_URL = 'https://kcross-india-store.kcross.workers.dev';
export const DEFAULT_OPENWA_APP_ID = 'kcrossindia-store';

const APP_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const OTP_RE = /^\d{4,8}$/;
const PLACEHOLDER_WA_KEY_RE = /^wa_(?:live|test)_(?:your_key|example|placeholder|xxx)/i;

export function sanitizeOpenWaApiKey(rawKey?: string | null): string {
  const cleaned = sanitizeConfiguredApiKey(rawKey);
  if (!cleaned || PLACEHOLDER_WA_KEY_RE.test(cleaned)) {
    return '';
  }
  return cleaned;
}

export function normalizeOpenWaAppId(rawAppId?: string | null): string {
  const trimmed = (rawAppId ?? '').trim();
  if (!trimmed || !APP_ID_RE.test(trimmed)) {
    return DEFAULT_OPENWA_APP_ID;
  }
  return trimmed;
}

export function sanitizeOpenWaBaseUrl(rawUrl?: string | null): string | null {
  const candidate = (rawUrl ?? '').trim() || DEFAULT_OPENWA_BASE_URL;
  if (!isSafeHttpsWebhookUrl(candidate)) return null;
  try {
    const parsed = new URL(candidate);
    return parsed.origin;
  } catch {
    return null;
  }
}

export function normalizeOpenWaPhone(rawPhone: string, dialCode = '+91'): string {
  const e164 = normalizePhoneNumberWithCountry(rawPhone, dialCode);
  if (!e164) return '';
  const digits = e164.replace(/\D/g, '');
  if (!/^[1-9]\d{7,14}$/.test(digits)) return '';
  return digits;
}

export function validateOpenWaOtpCode(rawOtp: string): string | null {
  const digits = (rawOtp ?? '').replace(/\D/g, '');
  if (!OTP_RE.test(digits)) {
    return 'Enter the numeric OTP code sent to your WhatsApp.';
  }
  return null;
}

export function buildOpenWaOtpUrl(
  baseUrl: string | null | undefined,
  appId: string | null | undefined,
  action: 'send-otp' | 'verify-otp'
): string | null {
  const origin = sanitizeOpenWaBaseUrl(baseUrl);
  if (!origin) return null;
  const trimmedApp = (appId ?? '').trim();
  const safeAppId = trimmedApp || DEFAULT_OPENWA_APP_ID;
  if (!APP_ID_RE.test(safeAppId)) {
    return null;
  }
  const url = new URL(`${origin}/api/v1/apps/${encodeURIComponent(safeAppId)}/${action}`);
  return url.toString();
}

const MESSAGE_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;

function sanitizeText(value: unknown, maxLen = 200): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.replace(/[\r\n\t\0]+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : undefined;
}

export interface ParsedOpenWaSendResult {
  ok: true;
  app: string;
  message: string;
  expiresIn?: number;
  messageId?: string;
}

export function parseOpenWaSendResponse(
  httpOk: boolean,
  payload: unknown,
  fallbackAppId: string
): ParsedOpenWaSendResult | { ok: false; error: string } {
  const data =
    payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  if (!httpOk || data.ok !== true) {
    return {
      ok: false,
      error:
        sanitizeText(data.error) ||
        sanitizeText(data.message) ||
        'WhatsApp OTP gateway rejected the send request.',
    };
  }

  const app =
    typeof data.app === 'string' && APP_ID_RE.test(data.app.trim())
      ? data.app.trim()
      : normalizeOpenWaAppId(fallbackAppId);
  const expiresIn =
    typeof data.expiresIn === 'number' &&
    Number.isFinite(data.expiresIn) &&
    data.expiresIn >= 30 &&
    data.expiresIn <= 3600
      ? Math.round(data.expiresIn)
      : undefined;
  const messageId =
    typeof data.messageId === 'string' && MESSAGE_ID_RE.test(data.messageId.trim())
      ? data.messageId.trim()
      : undefined;

  return {
    ok: true,
    app,
    message: sanitizeText(data.message) || 'WhatsApp OTP sent.',
    ...(expiresIn !== undefined ? { expiresIn } : {}),
    ...(messageId ? { messageId } : {}),
  };
}

export interface ParsedOpenWaVerifyResult {
  ok: true;
  verified: true;
  app: string;
  message: string;
}

export function parseOpenWaVerifyResponse(
  httpOk: boolean,
  payload: unknown,
  fallbackAppId: string
): ParsedOpenWaVerifyResult | { ok: false; verified: false; error: string } {
  const data =
    payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  if (!httpOk || data.ok !== true || data.verified !== true) {
    return {
      ok: false,
      verified: false,
      error:
        sanitizeText(data.error) ||
        sanitizeText(data.message) ||
        'Invalid or expired WhatsApp OTP code.',
    };
  }

  const app =
    typeof data.app === 'string' && APP_ID_RE.test(data.app.trim())
      ? data.app.trim()
      : normalizeOpenWaAppId(fallbackAppId);

  return {
    ok: true,
    verified: true,
    app,
    message: sanitizeText(data.message) || 'OTP verified successfully.',
  };
}

