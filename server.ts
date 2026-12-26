import 'dotenv/config';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  buildResendSuppressionUrl,
  normalizeSuppressionEmail,
  normalizeSuppressionIdentifier,
  sanitizeResendErrorStatus,
} from './src/utils/resendSuppressions.ts';
import {
  extractGeminiPromptText,
  GEMINI_ACTIVE_TEXT_MODEL,
  isSafeHttpsWebhookUrl,
  normalizeCommerceBackendOrdersUrl,
  sanitizeConfiguredApiKey,
} from './src/utils/storeLogic.ts';
import {
  buildOpenWaOtpUrl,
  normalizeOpenWaAppId,
  normalizeOpenWaPhone,
  sanitizeOpenWaApiKey,
  sanitizeOpenWaBaseUrl,
  validateOpenWaOtpCode,
} from './src/utils/openwaOtp.ts';

const localEnvFile = path.resolve(import.meta.dirname, '.env.local');
if (fs.existsSync(localEnvFile)) {
  dotenv.config({ path: localEnvFile, override: false });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_STATUSES = new Set(['Confirmed', 'Packed', 'In Transit', 'Delivered']);
const STAGE_MAP: Record<string, 'Placed' | 'Processing' | 'Shipped' | 'Delivered'> = {
  Confirmed: 'Placed',
  Packed: 'Processing',
  'In Transit': 'Shipped',
  Delivered: 'Delivered',
};

interface SandboxOrderEntry {
  order: {
    id: string;
    entity: 'order';
    amount: number;
    amount_due: number;
    amount_paid: number;
    attempts: number;
    created_at: number;
    currency: 'INR';
    notes: Record<string, string>;
    offer_id: null;
    receipt: string;
    status: 'created' | 'attempted' | 'paid';
  };
  sandboxToken: string;
  createdAtMs: number;
}

const SANDBOX_SIGNING_SECRET = crypto.randomBytes(32);
const MAX_PENDING_SANDBOX_ORDERS = 500;
const pendingSandboxOrders = new Map<string, SandboxOrderEntry>();

function pruneExpiredSandboxOrders() {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, entry] of pendingSandboxOrders.entries()) {
    if (entry.createdAtMs < cutoff) {
      pendingSandboxOrders.delete(id);
    }
  }
  while (pendingSandboxOrders.size >= MAX_PENDING_SANDBOX_ORDERS) {
    const oldestKey = pendingSandboxOrders.keys().next().value;
    if (!oldestKey) break;
    pendingSandboxOrders.delete(oldestKey);
  }
}

function stripHeaderNewlines(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const buckets = new Map<string, { count: number; resetAtMs: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (buckets.size > 2000) {
      for (const [key, bucket] of buckets.entries()) {
        if (bucket.resetAtMs <= now) buckets.delete(key);
      }
    }
    const clientIp = (
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]
        : '') ||
      req.socket.remoteAddress ||
      'unknown'
    ).trim();
    const existing = buckets.get(clientIp);
    if (!existing || existing.resetAtMs <= now) {
      buckets.set(clientIp, { count: 1, resetAtMs: now + options.windowMs });
      next();
      return;
    }
    existing.count += 1;
    if (existing.count > options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }
    next();
  };
}

const ALLOWED_PAYMENT_METHODS = new Set(['UPI', 'Card', 'COD']);

function sanitizeShippingAddress(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const cleaned: Record<string, string> = {};
  const fields: Array<[string, number]> = [
    ['customerName', 120],
    ['address', 300],
    ['city', 80],
    ['state', 80],
    ['pinCode', 12],
    ['phoneNumber', 24],
    ['country', 60],
  ];
  for (const [key, maxLen] of fields) {
    if (typeof obj[key] === 'string' && obj[key].trim()) {
      cleaned[key] = stripHeaderNewlines(obj[key]).slice(0, maxLen);
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : null;
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

interface NotifyRequestBody {
  orderNumber?: unknown;
  status?: unknown;
  recipientEmail?: unknown;
  customerName?: unknown;
  total?: unknown;
  paymentMethod?: unknown;
  itemsSummary?: unknown;
  estimatedDelivery?: unknown;
}

const DEFAULT_WORKERS_ORDER_NOTIFY_URL =
  'https://kcross-india-store.kcross-net.workers.dev/api/orders/notify';

const DEFAULT_LINKED_ORDER_NOTIFY_URL =
  'https://ais-dev-m74s7pmzbjtzijkkao2zb3-175090436975.asia-east1.run.app/api/orders/notify';

const DEFAULT_COMMERCE_BACKEND_ORDERS_URL =
  'https://shopifying-commerce-backend.kcross-net.workers.dev/api/orders';

const DEFAULT_LINKED_ORDER_NOTIFY_URLS = [
  DEFAULT_WORKERS_ORDER_NOTIFY_URL,
  DEFAULT_LINKED_ORDER_NOTIFY_URL,
] as const;

const CLOUD_RUN_AI_STUDIO_ORIGIN_RE =
  /^https:\/\/ais-(?:dev|pre)-[a-z0-9-]+-\d+\.[a-z0-9-]+\.run\.app$/i;

function isSafeHttpsEndpoint(rawUrl: string): boolean {
  return isSafeHttpsWebhookUrl(rawUrl);
}

function isTrustedOrderNotifyOrigin(origin: string): boolean {
  const trimmed = (origin || '').trim();
  if (!trimmed) return false;
  try {
    const normalized = new URL(trimmed).origin;
    if (
      normalized === 'http://localhost:3000' ||
      normalized === 'https://localhost:3000' ||
      normalized === 'https://kcrossindia.store' ||
      normalized === 'https://www.kcrossindia.store' ||
      normalized === 'https://kcross-india-store.kcross-net.workers.dev' ||
      normalized === 'https://shopifying-commerce-backend.kcross-net.workers.dev' ||
      CLOUD_RUN_AI_STUDIO_ORIGIN_RE.test(normalized)
    ) {
      return true;
    }
    const appUrl = (process.env.APP_URL || '').trim();
    if (appUrl) {
      try {
        if (new URL(appUrl).origin === normalized) {
          return true;
        }
      } catch {
        // Ignore malformed APP_URL
      }
    }
    return false;
  } catch {
    return false;
  }
}

function resolveOrderNotifyTargetUrls(): string[] {
  const seen = new Set<string>();
  const targets: string[] = [];

  const addCandidate = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || !isSafeHttpsEndpoint(trimmed)) return;
    try {
      const normalized = new URL(trimmed).toString();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        targets.push(normalized);
      }
    } catch {
      // Ignore malformed candidate
    }
  };

  for (const url of DEFAULT_LINKED_ORDER_NOTIFY_URLS) {
    addCandidate(url);
  }
  const configured = (process.env.ORDER_EMAIL_WEBHOOK_URL || '').trim();
  if (configured) {
    for (const part of configured.split(',')) {
      addCandidate(part);
    }
  }
  if (storeSyncState.connection.webhookEnabled && storeSyncState.connection.webhookUrl) {
    addCandidate(storeSyncState.connection.webhookUrl);
  }
  return targets;
}

function isSelfLoopEndpoint(targetUrl: string): boolean {
  const appUrl = (process.env.APP_URL || '').trim();
  if (!appUrl) return false;
  try {
    const target = new URL(targetUrl);
    const self = new URL(appUrl);
    return target.origin === self.origin && target.pathname === '/api/orders/notify';
  } catch {
    return false;
  }
}

interface StoreSyncWebhookLog {
  id: string;
  event: string;
  payloadSummary: string;
  status: 'delivered' | 'queued' | 'failed';
  statusCode: number;
  createdAt: string;
}

interface StoreSyncConnectionState {
  storeName: string;
  tagline: string;
  domain: string;
  backupBackendUrl: string;
  currency: 'INR';
  webhookUrl: string;
  webhookEnabled: boolean;
  autoSyncStorefront: boolean;
  lastSyncAt: string;
  syncStatus: 'connected' | 'disconnected';
}

const storeSyncState: {
  connection: StoreSyncConnectionState;
  counts: {
    products: number;
    priceLogs: number;
    inventoryMovements: number;
    customers: number;
    orders: number;
  };
  webhookLogs: StoreSyncWebhookLog[];
} = {
  connection: {
    storeName: 'kcross india store',
    tagline: 'India Beauty Commerce',
    domain: isSafeHttpsEndpoint(process.env.STORE_SYNC_DOMAIN || '')
      ? new URL((process.env.STORE_SYNC_DOMAIN || '').trim()).origin
      : 'https://kcross-india-store.kcross-net.workers.dev',
    backupBackendUrl: '',
    currency: 'INR',
    webhookUrl: DEFAULT_WORKERS_ORDER_NOTIFY_URL,
    webhookEnabled: true,
    autoSyncStorefront: true,
    lastSyncAt: '2026-12-07T08:28:23.299Z',
    syncStatus: 'connected',
  },
  counts: {
    products: 0,
    priceLogs: 0,
    inventoryMovements: 0,
    customers: 0,
    orders: 0,
  },
  webhookLogs: [
    {
      id: 'wh_96272744',
      event: 'backup.restored',
      payloadSummary: 'Restored backup snapshot (0 products, 0 orders, 0 customers)',
      status: 'delivered',
      statusCode: 200,
      createdAt: '2026-12-07T08:28:23.299Z',
    },
  ],
};

function appendStoreSyncLog(entry: StoreSyncWebhookLog) {
  storeSyncState.webhookLogs = [entry, ...storeSyncState.webhookLogs].slice(0, 25);
  storeSyncState.connection.lastSyncAt = entry.createdAt;
}

function getConfiguredSyncApiKey(): string {
  return sanitizeConfiguredApiKey(process.env.STORE_SYNC_API_KEY);
}

function extractRequestApiKey(req: Request): string {
  const headerKey = req.headers['x-api-key'];
  if (typeof headerKey === 'string' && headerKey.trim()) {
    return headerKey.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

function resolveCommerceBackendOrdersUrl(): string | null {
  const normalized = normalizeCommerceBackendOrdersUrl(process.env.COMMERCE_BACKEND_ORDERS_URL);
  return normalized && isSafeHttpsEndpoint(normalized) ? normalized : null;
}

function buildEmailCopy(params: {
  orderNumber: string;
  stage: 'Placed' | 'Processing' | 'Shipped' | 'Delivered';
  customerName: string;
  total: number;
  paymentMethod: string;
  itemsSummary: string;
  estimatedDelivery: string;
}): { subject: string; previewText: string; textBody: string } {
  const orderNumber = stripHeaderNewlines(params.orderNumber).slice(0, 32);
  const stage = params.stage;
  const customerName = stripHeaderNewlines(params.customerName).slice(0, 120) || 'Customer';
  const total = params.total;
  const paymentMethod = stripHeaderNewlines(params.paymentMethod).slice(0, 16) || 'UPI';
  const itemsSummary = stripHeaderNewlines(params.itemsSummary).slice(0, 600);
  const estimatedDelivery = stripHeaderNewlines(params.estimatedDelivery).slice(0, 140);
  const formattedTotal = '₹' + Math.round(total).toLocaleString('en-IN');

  if (stage === 'Placed') {
    return {
      subject: `Order ${orderNumber} Placed — kcross india store (${formattedTotal})`,
      previewText: `Hi ${customerName}, your order ${orderNumber} via ${paymentMethod} is placed and queued for studio packing.`,
      textBody: `Hi ${customerName},\n\nThank you for shopping at kcross india store.\nOrder ${orderNumber} (${formattedTotal} via ${paymentMethod}) is now Placed.\nItems: ${itemsSummary}\nEstimated Delivery: ${estimatedDelivery}\n`,
    };
  }
  if (stage === 'Processing') {
    return {
      subject: `Order ${orderNumber} is Processing — Quality Check & Packing`,
      previewText: `Good news ${customerName}, your beauty edit for ${orderNumber} is being packed at our Mumbai studio hub.`,
      textBody: `Hi ${customerName},\n\nOrder ${orderNumber} is now Processing.\nOur team is completing batch checks and protective packaging for: ${itemsSummary}.\nEstimated Delivery: ${estimatedDelivery}\n`,
    };
  }
  if (stage === 'Shipped') {
    return {
      subject: `Order ${orderNumber} Shipped — Track Your Parcel`,
      previewText: `Your parcel for ${orderNumber} has left our fulfillment center and is on its way.`,
      textBody: `Hi ${customerName},\n\nOrder ${orderNumber} has Shipped!\nItems: ${itemsSummary}\nEstimated Delivery: ${estimatedDelivery}\n`,
    };
  }
  return {
    subject: `Order ${orderNumber} Delivered — Enjoy Your Routine`,
    previewText: `Order ${orderNumber} has been delivered to your address. Thank you for choosing kcross india store.`,
    textBody: `Hi ${customerName},\n\nOrder ${orderNumber} has been Delivered.\nItems: ${itemsSummary}\nWe hope you love your routine!\n`,
  };
}

function getValidRazorpayCredentials(): { keyId: string; keySecret: string } | null {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) return null;
  if (!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(keyId)) return null;
  if (
    keySecret === keyId ||
    /^rzp_(test|live)_/i.test(keySecret) ||
    /^(YOUR_KEY_SECRET|\[YOUR_KEY_SECRET\]|MY_|REPLACE_|changeme)/i.test(keySecret)
  ) {
    return null;
  }
  return { keyId, keySecret };
}

function sanitizeMerchantDisplayName(rawName: unknown): string {
  const fallback = 'kcross india store';
  if (typeof rawName !== 'string') return fallback;
  const trimmed = rawName.trim().slice(0, 60);
  if (!trimmed) return fallback;
  if (/^(YOUR_|\[YOUR_|MY_|REPLACE_|changeme|undefined|null)/i.test(trimmed)) {
    return fallback;
  }
  if (/^rzp_(test|live)_/i.test(trimmed)) {
    return fallback;
  }
  const hasSpaces = /\s/.test(trimmed);
  const looksLikeOpaqueToken =
    !hasSpaces &&
    trimmed.length >= 10 &&
    /^[A-Za-z0-9_-]+$/.test(trimmed) &&
    /[A-Z]/.test(trimmed) &&
    /[a-z]/.test(trimmed) &&
    /\d/.test(trimmed);
  if (looksLikeOpaqueToken) {
    return fallback;
  }
  return trimmed;
}

function getMerchantUpiConfig(): { merchantVpa: string; merchantName: string } {
  const rawVpa = (process.env.MERCHANT_UPI_VPA || 'kcross.net@axl').trim();
  const merchantVpa = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/.test(rawVpa)
    ? rawVpa
    : 'kcross.net@axl';
  const merchantName = sanitizeMerchantDisplayName(process.env.MERCHANT_UPI_NAME);
  return { merchantVpa, merchantName };
}

function getConfiguredGeminiApiKey(): string {
  return sanitizeConfiguredApiKey(process.env.GEMINI_API_KEY);
}

function createServerGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function classifyGeminiUpstreamError(error: unknown): {
  statusCode: number;
  code: string;
  message: string;
} {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const rawStatus =
    typeof (error as { status?: unknown })?.status === 'number'
      ? ((error as { status: number }).status)
      : 0;

  if (
    rawStatus === 401 ||
    rawStatus === 403 ||
    /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(rawMessage)
  ) {
    return {
      statusCode: 403,
      code: 'API_KEY_INVALID',
      message:
        'The Gemini API key could not be verified. Please check GEMINI_API_KEY in the Settings > Secrets panel.',
    };
  }
  if (rawStatus === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(rawMessage)) {
    return {
      statusCode: 429,
      code: 'RESOURCE_EXHAUSTED',
      message:
        'Gemini API quota limit reached. Please wait a moment or select a billing-enabled API key in Settings > Secrets.',
    };
  }
  if (rawStatus === 404 || /NOT_FOUND|is not found/i.test(rawMessage)) {
    return {
      statusCode: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'The configured Gemini model endpoint is unavailable.',
    };
  }
  if (rawStatus === 400 || /INVALID_ARGUMENT/i.test(rawMessage)) {
    return {
      statusCode: 400,
      code: 'INVALID_ARGUMENT',
      message: 'Please provide a clear text prompt for the Gemini API.',
    };
  }
  return {
    statusCode: 502,
    code: 'GEMINI_UPSTREAM_ERROR',
    message: rawMessage || 'Unable to reach Gemini API right now.',
  };
}

let failedLiveAuthKeyId: string | null = null;

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Content-Security-Policy', "object-src 'none'; base-uri 'self'");
    if (process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  const standardApiLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });
  const strictApiLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 15 });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.use(
    ['/api/auth', '/api/orders/notify', '/api/store-sync', '/api/commerce', '/api/gemini', '/api/payments'],
    (req: Request, res: Response, next: NextFunction) => {
      const origin = req.headers.origin;
      const isTrusted = typeof origin === 'string' && isTrustedOrderNotifyOrigin(origin);
      if (isTrusted && typeof origin === 'string') {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key');
      }
      if (req.method === 'OPTIONS') {
        res.status(isTrusted ? 204 : 403).end();
        return;
      }
      if (req.method === 'POST' && typeof origin === 'string' && origin.trim() && !isTrusted) {
        res.status(403).json({ ok: false, error: 'Origin is not permitted.' });
        return;
      }
      next();
    }
  );

  app.post('/api/auth/openwa/send-otp', strictApiLimiter);
  app.post('/api/auth/openwa/verify-otp', strictApiLimiter);
  app.post('/api/gemini/generate', standardApiLimiter);
  app.post('/api/commerce/orders', standardApiLimiter);
  app.post('/api/orders/notify', standardApiLimiter);
  app.post('/api/payments/razorpay/order', standardApiLimiter);
  app.post('/api/payments/razorpay/verify', standardApiLimiter);
  app.post('/api/store-sync/import', strictApiLimiter);
  app.use('/api/resend/suppressions', strictApiLimiter);

  const openWaVerificationSecret = crypto.randomBytes(32);

  function getOpenWaServerConfig(): {
    apiKey: string;
    appId: string;
    baseOrigin: string | null;
  } {
    return {
      apiKey: sanitizeOpenWaApiKey(process.env.OPENWA_OTP_API_KEY),
      appId: normalizeOpenWaAppId(process.env.OPENWA_OTP_APP_ID),
      baseOrigin: sanitizeOpenWaBaseUrl(process.env.OPENWA_OTP_BASE_URL),
    };
  }

  app.get('/api/auth/openwa/status', (_req: Request, res: Response) => {
    const cfg = getOpenWaServerConfig();
    res.json({
      ok: true,
      configured: Boolean(cfg.apiKey && cfg.baseOrigin),
      appId: cfg.appId,
      baseOrigin: cfg.baseOrigin,
    });
  });

  app.post('/api/auth/openwa/send-otp', async (req: Request, res: Response) => {
    const cfg = getOpenWaServerConfig();
    if (!cfg.apiKey) {
      res.status(503).json({
        ok: false,
        error:
          'OPENWA_OTP_API_KEY is not configured. Add your wa_live_ key in Settings > Secrets.',
      });
      return;
    }
    const targetUrl = buildOpenWaOtpUrl(cfg.baseOrigin, cfg.appId, 'send-otp');
    if (!targetUrl) {
      res.status(503).json({
        ok: false,
        error: 'OPENWA_OTP_BASE_URL must be a valid public HTTPS URL.',
      });
      return;
    }

    const body = (req.body || {}) as { phone?: unknown; countryDialCode?: unknown };
    const rawPhone = typeof body.phone === 'string' ? body.phone : '';
    const dialCode = typeof body.countryDialCode === 'string' ? body.countryDialCode : '+91';
    const phoneDigits = normalizeOpenWaPhone(rawPhone, dialCode);
    if (!phoneDigits) {
      res.status(400).json({
        ok: false,
        error: 'Enter a valid mobile phone number with country code.',
      });
      return;
    }

    try {
      const upstream = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-api-key': cfg.apiKey,
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ phone: phoneDigits }),
      });
      const payload = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
      if (!upstream.ok || payload.ok === false || payload.success === false) {
        const msg =
          typeof payload.error === 'string'
            ? payload.error
            : typeof payload.message === 'string'
              ? payload.message
              : 'WhatsApp OTP gateway rejected the send request.';
        res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
          ok: false,
          error: stripHeaderNewlines(msg).slice(0, 200),
        });
        return;
      }

      res.status(200).json({
        ok: true,
        phone: `+${phoneDigits}`,
        channel: 'whatsapp',
        message: 'WhatsApp OTP sent.',
      });
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Unable to reach OpenWA-OTP gateway right now.',
      });
    }
  });

  app.post('/api/auth/openwa/verify-otp', async (req: Request, res: Response) => {
    const cfg = getOpenWaServerConfig();
    if (!cfg.apiKey) {
      res.status(503).json({
        ok: false,
        error:
          'OPENWA_OTP_API_KEY is not configured. Add your wa_live_ key in Settings > Secrets.',
      });
      return;
    }
    const targetUrl = buildOpenWaOtpUrl(cfg.baseOrigin, cfg.appId, 'verify-otp');
    if (!targetUrl) {
      res.status(503).json({
        ok: false,
        error: 'OPENWA_OTP_BASE_URL must be a valid public HTTPS URL.',
      });
      return;
    }

    const body = (req.body || {}) as {
      phone?: unknown;
      otp?: unknown;
      countryDialCode?: unknown;
    };
    const rawPhone = typeof body.phone === 'string' ? body.phone : '';
    const rawOtp = typeof body.otp === 'string' ? body.otp : '';
    const dialCode = typeof body.countryDialCode === 'string' ? body.countryDialCode : '+91';
    const phoneDigits = normalizeOpenWaPhone(rawPhone, dialCode);
    if (!phoneDigits) {
      res.status(400).json({
        ok: false,
        error: 'Enter a valid mobile phone number with country code.',
      });
      return;
    }
    const otpErr = validateOpenWaOtpCode(rawOtp);
    if (otpErr) {
      res.status(400).json({
        ok: false,
        verified: false,
        error: otpErr,
      });
      return;
    }
    const otpDigits = rawOtp.replace(/\D/g, '');

    try {
      const upstream = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-api-key': cfg.apiKey,
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ phone: phoneDigits, otp: otpDigits }),
      });
      const payload = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
      const isVerified =
        upstream.ok &&
        payload.ok !== false &&
        payload.success !== false &&
        payload.verified !== false;

      if (!isVerified) {
        const msg =
          typeof payload.error === 'string'
            ? payload.error
            : typeof payload.message === 'string'
              ? payload.message
              : 'Invalid or expired WhatsApp OTP code.';
        res.status(upstream.status >= 400 && upstream.status < 500 ? upstream.status : 400).json({
          ok: false,
          verified: false,
          error: stripHeaderNewlines(msg).slice(0, 200),
        });
        return;
      }

      const issuedAt = Math.floor(Date.now() / 1000);
      const verificationToken = crypto
        .createHmac('sha256', openWaVerificationSecret)
        .update(`${phoneDigits}|${cfg.appId}|${issuedAt}`)
        .digest('hex');

      res.status(200).json({
        ok: true,
        verified: true,
        phone: `+${phoneDigits}`,
        channel: 'whatsapp',
        verificationToken,
      });
    } catch {
      res.status(502).json({
        ok: false,
        verified: false,
        error: 'Unable to reach OpenWA-OTP gateway right now.',
      });
    }
  });

  app.get('/api/gemini/status', (_req: Request, res: Response) => {
    const apiKey = getConfiguredGeminiApiKey();
    res.json({
      ok: true,
      configured: Boolean(apiKey),
      model: GEMINI_ACTIVE_TEXT_MODEL,
    });
  });

  app.post('/api/gemini/generate', async (req: Request, res: Response) => {
    const apiKey = getConfiguredGeminiApiKey();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'API_KEY_MISSING',
        error:
          'GEMINI_API_KEY is not configured. Please add your API key in the Settings > Secrets panel.',
      });
      return;
    }

    const prompt = extractGeminiPromptText(req.body);
    if (!prompt) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_PROMPT',
        error: 'A non-empty text prompt is required.',
      });
      return;
    }

    const rawSystemInstruction =
      req.body && typeof req.body === 'object' && typeof (req.body as { systemInstruction?: unknown }).systemInstruction === 'string'
        ? (req.body as { systemInstruction: string }).systemInstruction.trim().slice(0, 600)
        : '';

    const ai = createServerGeminiClient(apiKey);
    const maxAttempts = 3;
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: GEMINI_ACTIVE_TEXT_MODEL,
          contents: prompt,
          config: {
            ...(rawSystemInstruction ? { systemInstruction: rawSystemInstruction } : {}),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });

        const text = (response.text || '').trim();
        if (!text) {
          res.status(502).json({
            ok: false,
            code: 'EMPTY_RESPONSE',
            error: 'Gemini returned an empty response. Please try rephrasing your question.',
          });
          return;
        }

        res.status(200).json({
          ok: true,
          model: GEMINI_ACTIVE_TEXT_MODEL,
          text,
        });
        return;
      } catch (err) {
        lastError = err;
        const classified = classifyGeminiUpstreamError(err);
        if (classified.statusCode >= 500 && attempt < maxAttempts) {
          await sleepMs(250 * 2 ** (attempt - 1));
          continue;
        }
        res.status(classified.statusCode).json({
          ok: false,
          code: classified.code,
          error: classified.message,
        });
        return;
      }
    }

    const finalErr = classifyGeminiUpstreamError(lastError);
    res.status(finalErr.statusCode).json({
      ok: false,
      code: finalErr.code,
      error: finalErr.message,
    });
  });

  app.get('/api/commerce/status', (_req: Request, res: Response) => {
    const ordersEndpoint = resolveCommerceBackendOrdersUrl();
    res.json({
      ok: true,
      connected: Boolean(ordersEndpoint),
      ordersEndpoint,
    });
  });

  app.post('/api/commerce/orders', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      user_id?: unknown;
      orderNumber?: unknown;
      items?: unknown;
      total?: unknown;
      subtotal?: unknown;
      couponDiscount?: unknown;
      shippingFee?: unknown;
      currency?: unknown;
      status?: unknown;
      paymentMethod?: unknown;
      paymentRef?: unknown;
      customerName?: unknown;
      email?: unknown;
      shippingAddress?: unknown;
      placedAt?: unknown;
    };

    const userId = typeof body.user_id === 'string' ? body.user_id.trim().slice(0, 128) : '';
    const orderNumber =
      typeof body.orderNumber === 'string' ? body.orderNumber.trim().toUpperCase().slice(0, 32) : '';
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const total = Number(body.total);

    if (!userId) {
      res.status(400).json({ ok: false, error: 'Valid user_id is required.' });
      return;
    }
    if (!orderNumber || !/^[A-Z0-9-]+$/.test(orderNumber)) {
      res.status(400).json({ ok: false, error: 'Valid orderNumber is required.' });
      return;
    }
    if (rawItems.length === 0 || rawItems.length > 50) {
      res.status(400).json({ ok: false, error: 'Order must contain between 1 and 50 items.' });
      return;
    }
    if (!Number.isFinite(total) || total < 0 || total > 500000) {
      res.status(400).json({ ok: false, error: 'Invalid order total.' });
      return;
    }

    const sanitizedItems = rawItems
      .map((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
        const entry = item as Record<string, unknown>;
        const quantity = Number(entry.quantity);
        const price = Number(entry.price);
        if (!Number.isFinite(quantity) || quantity < 1 || quantity > 100) return null;
        if (!Number.isFinite(price) || price < 0 || price > 500000) return null;
        return {
          productId:
            typeof entry.productId === 'string' ? entry.productId.trim().slice(0, 64) : '',
          sku: typeof entry.sku === 'string' ? entry.sku.trim().slice(0, 64) : '',
          brand: typeof entry.brand === 'string' ? entry.brand.trim().slice(0, 80) : '',
          name: typeof entry.name === 'string' ? entry.name.trim().slice(0, 160) : 'Beauty Item',
          variantLabel:
            typeof entry.variantLabel === 'string' ? entry.variantLabel.trim().slice(0, 80) : '',
          quantity: Math.round(quantity),
          price,
        };
      })
      .filter((it): it is NonNullable<typeof it> => it !== null);

    if (sanitizedItems.length === 0) {
      res.status(400).json({ ok: false, error: 'Valid order items are required.' });
      return;
    }

    const ordersEndpoint = resolveCommerceBackendOrdersUrl();
    if (!ordersEndpoint || !isSafeHttpsEndpoint(ordersEndpoint) || isSelfLoopEndpoint(ordersEndpoint)) {
      res.status(503).json({ ok: false, error: 'Commerce backend orders URL is unavailable.' });
      return;
    }

    const forwardHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    const configuredSyncKey = getConfiguredSyncApiKey();
    const callerAuth = req.headers.authorization;
    if (configuredSyncKey) {
      forwardHeaders['X-API-Key'] = configuredSyncKey;
      forwardHeaders.Authorization = `Bearer ${configuredSyncKey}`;
    } else if (typeof callerAuth === 'string' && callerAuth.toLowerCase().startsWith('bearer ')) {
      const token = callerAuth.slice(7).trim();
      if (token && token.length <= 4096) {
        forwardHeaders.Authorization = `Bearer ${token}`;
      }
    }

    const forwardBody = {
      user_id: userId,
      orderNumber,
      items: sanitizedItems,
      total,
      subtotal:
        typeof body.subtotal === 'number' && Number.isFinite(body.subtotal) ? body.subtotal : total,
      couponDiscount:
        typeof body.couponDiscount === 'number' && Number.isFinite(body.couponDiscount)
          ? body.couponDiscount
          : 0,
      shippingFee:
        typeof body.shippingFee === 'number' && Number.isFinite(body.shippingFee)
          ? body.shippingFee
          : 0,
      currency: 'INR',
      status: 'new',
      paymentMethod:
        typeof body.paymentMethod === 'string' && ALLOWED_PAYMENT_METHODS.has(body.paymentMethod.trim())
          ? body.paymentMethod.trim()
          : 'UPI',
      ...(typeof body.paymentRef === 'string' && body.paymentRef.trim()
        ? { paymentRef: stripHeaderNewlines(body.paymentRef).slice(0, 80) }
        : {}),
      customerName:
        typeof body.customerName === 'string'
          ? stripHeaderNewlines(body.customerName).slice(0, 120)
          : 'Customer',
      email:
        typeof body.email === 'string' && EMAIL_RE.test(body.email.trim())
          ? stripHeaderNewlines(body.email).slice(0, 160)
          : '',
      ...(() => {
        const safeAddr = sanitizeShippingAddress(body.shippingAddress);
        return safeAddr ? { shippingAddress: safeAddr } : {};
      })(),
      placedAt:
        typeof body.placedAt === 'string' && !Number.isNaN(Date.parse(body.placedAt))
          ? new Date(body.placedAt).toISOString()
          : new Date().toISOString(),
    };

    let synced = false;
    let remoteOrderId: string | undefined;

    try {
      const resp = await fetch(ordersEndpoint, {
        method: 'POST',
        headers: forwardHeaders,
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
        body: JSON.stringify(forwardBody),
      });
      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (resp.ok && !contentType.includes('text/html')) {
        if (contentType.includes('application/json')) {
          const remoteData = (await resp.json().catch(() => null)) as {
            orderId?: unknown;
            id?: unknown;
            order?: { id?: unknown; orderId?: unknown };
          } | null;
          const candidateId =
            remoteData?.orderId ?? remoteData?.id ?? remoteData?.order?.orderId ?? remoteData?.order?.id;
          if (typeof candidateId === 'string' && candidateId.trim()) {
            remoteOrderId = candidateId.trim().slice(0, 64);
          }
          synced = true;
        }
      }
    } catch {
      // Fallback cleanly to queued sync
    }

    appendStoreSyncLog({
      id: `wh_${Date.now().toString(36)}`,
      event: 'order.created',
      payloadSummary: `Order ${orderNumber} (₹${Math.round(total)}) submitted to Commerce Backend`,
      status: synced ? 'delivered' : 'queued',
      statusCode: 200,
      createdAt: new Date().toISOString(),
    });

    res.status(200).json({
      ok: true,
      synced,
      orderId: remoteOrderId || orderNumber,
      orderNumber,
      backendUrl: ordersEndpoint,
    });
  });

  app.get('/api/orders/notify/status', (_req: Request, res: Response) => {
    const targets = resolveOrderNotifyTargetUrls();
    const primaryUrl = targets[0] || null;
    let targetOrigin: string | null = null;
    let targetPath: string | null = null;
    if (primaryUrl) {
      try {
        const parsed = new URL(primaryUrl);
        targetOrigin = parsed.origin;
        targetPath = parsed.pathname;
      } catch {
        // Ignore parse error
      }
    }
    res.json({
      ok: true,
      connected: targets.length > 0 && storeSyncState.connection.syncStatus === 'connected',
      storeName: storeSyncState.connection.storeName,
      domain: storeSyncState.connection.domain,
      syncStatus: storeSyncState.connection.syncStatus,
      webhookEnabled: storeSyncState.connection.webhookEnabled,
      autoSyncStorefront: storeSyncState.connection.autoSyncStorefront,
      targetOrigin,
      targetPath,
      linkedUrl: primaryUrl,
      targets,
    });
  });

  app.get('/api/store-sync/connection', (req: Request, res: Response) => {
    const configuredKey = getConfiguredSyncApiKey();
    const suppliedKey = extractRequestApiKey(req);
    const isAuthorized = Boolean(
      configuredKey && suppliedKey && timingSafeHexEqual(suppliedKey, configuredKey)
    );
    const targets = resolveOrderNotifyTargetUrls();
    res.json({
      ok: true,
      connection: {
        storeName: storeSyncState.connection.storeName,
        tagline: storeSyncState.connection.tagline,
        domain: storeSyncState.connection.domain,
        currency: storeSyncState.connection.currency,
        webhookEnabled: storeSyncState.connection.webhookEnabled,
        autoSyncStorefront: storeSyncState.connection.autoSyncStorefront,
        lastSyncAt: storeSyncState.connection.lastSyncAt,
        syncStatus: storeSyncState.connection.syncStatus,
        apiKeyConfigured: Boolean(configuredKey),
        ...(isAuthorized
          ? {
              backupBackendUrl: storeSyncState.connection.backupBackendUrl,
              webhookUrl: storeSyncState.connection.webhookUrl,
            }
          : {}),
      },
      counts: storeSyncState.counts,
      ...(isAuthorized
        ? {
            linkedTargets: targets,
            webhookLogs: storeSyncState.webhookLogs,
          }
        : {}),
    });
  });

  app.post('/api/store-sync/import', (req: Request, res: Response) => {
    const configuredKey = getConfiguredSyncApiKey();
    if (!configuredKey) {
      res.status(503).json({
        ok: false,
        error: 'STORE_SYNC_API_KEY is not configured on the server.',
      });
      return;
    }
    const suppliedKey = extractRequestApiKey(req);
    if (!suppliedKey || !timingSafeHexEqual(suppliedKey, configuredKey)) {
      res.status(401).json({
        ok: false,
        error: 'Invalid or missing store sync API key.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    const conn =
      body && typeof body === 'object' && !Array.isArray(body) && body.connection && typeof body.connection === 'object' && !Array.isArray(body.connection)
        ? (body.connection as Record<string, unknown>)
        : null;

    if (!conn) {
      res.status(400).json({ ok: false, error: 'Valid connection JSON object is required.' });
      return;
    }

    const rawDomain = typeof conn.domain === 'string' ? conn.domain.trim() : '';
    const rawWebhook = typeof conn.webhookUrl === 'string' ? conn.webhookUrl.trim() : '';
    const rawBackup = typeof conn.backupBackendUrl === 'string' ? conn.backupBackendUrl.trim() : '';

    if (rawDomain && !isSafeHttpsEndpoint(rawDomain)) {
      res.status(400).json({ ok: false, error: 'Connection domain must be a valid public HTTPS URL.' });
      return;
    }
    if (rawWebhook && !isSafeHttpsEndpoint(rawWebhook)) {
      res.status(400).json({ ok: false, error: 'Webhook URL must be a valid public HTTPS URL.' });
      return;
    }
    if (rawBackup && !isSafeHttpsEndpoint(rawBackup)) {
      res.status(400).json({ ok: false, error: 'Backup backend URL must be a valid public HTTPS URL.' });
      return;
    }

    storeSyncState.connection = {
      storeName:
        typeof conn.storeName === 'string' && conn.storeName.trim()
          ? conn.storeName.trim().slice(0, 80)
          : storeSyncState.connection.storeName,
      tagline:
        typeof conn.tagline === 'string' && conn.tagline.trim()
          ? conn.tagline.trim().slice(0, 120)
          : storeSyncState.connection.tagline,
      domain: rawDomain ? new URL(rawDomain).origin : storeSyncState.connection.domain,
      backupBackendUrl: rawBackup ? new URL(rawBackup).toString() : '',
      currency: 'INR',
      webhookUrl: rawWebhook ? new URL(rawWebhook).toString() : storeSyncState.connection.webhookUrl,
      webhookEnabled: conn.webhookEnabled !== false,
      autoSyncStorefront: conn.autoSyncStorefront !== false,
      lastSyncAt:
        typeof conn.lastSyncAt === 'string' && !Number.isNaN(Date.parse(conn.lastSyncAt))
          ? new Date(conn.lastSyncAt).toISOString()
          : new Date().toISOString(),
      syncStatus: conn.syncStatus === 'disconnected' ? 'disconnected' : 'connected',
    };

    storeSyncState.counts = {
      products: Array.isArray(body?.products) ? body.products.length : 0,
      priceLogs: Array.isArray(body?.priceLogs) ? body.priceLogs.length : 0,
      inventoryMovements: Array.isArray(body?.inventoryMovements)
        ? body.inventoryMovements.length
        : 0,
      customers: Array.isArray(body?.customers) ? body.customers.length : 0,
      orders: Array.isArray(body?.orders) ? body.orders.length : 0,
    };

    if (Array.isArray(body?.webhookLogs)) {
      const sanitizedLogs: StoreSyncWebhookLog[] = [];
      for (const item of body.webhookLogs.slice(0, 25)) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const logObj = item as Record<string, unknown>;
        const rawStatus = typeof logObj.status === 'string' ? logObj.status : 'delivered';
        sanitizedLogs.push({
          id:
            typeof logObj.id === 'string' && logObj.id.trim()
              ? logObj.id.trim().slice(0, 64)
              : `wh_${Date.now().toString(36)}`,
          event:
            typeof logObj.event === 'string' && logObj.event.trim()
              ? logObj.event.trim().slice(0, 64)
              : 'sync.event',
          payloadSummary:
            typeof logObj.payloadSummary === 'string'
              ? logObj.payloadSummary.trim().slice(0, 240)
              : '',
          status:
            rawStatus === 'failed' ? 'failed' : rawStatus === 'queued' ? 'queued' : 'delivered',
          statusCode:
            typeof logObj.statusCode === 'number' && Number.isFinite(logObj.statusCode)
              ? Math.min(599, Math.max(100, Math.round(logObj.statusCode)))
              : 200,
          createdAt:
            typeof logObj.createdAt === 'string' && !Number.isNaN(Date.parse(logObj.createdAt))
              ? new Date(logObj.createdAt).toISOString()
              : new Date().toISOString(),
        });
      }
      storeSyncState.webhookLogs = sanitizedLogs;
    }

    res.status(200).json({
      ok: true,
      connection: {
        ...storeSyncState.connection,
        apiKeyConfigured: true,
      },
      counts: storeSyncState.counts,
      linkedTargets: resolveOrderNotifyTargetUrls(),
    });
  });

  app.get('/api/payments/razorpay/config', (_req: Request, res: Response) => {
    const creds = getValidRazorpayCredentials();
    const configured = Boolean(creds && creds.keyId !== failedLiveAuthKeyId);
    const { merchantVpa, merchantName } = getMerchantUpiConfig();
    res.json({
      ok: true,
      configured,
      mode: configured ? 'live' : 'sandbox',
      currency: 'INR',
      merchantVpa,
      merchantName,
    });
  });

  app.post('/api/payments/razorpay/order', async (req: Request, res: Response) => {
    pruneExpiredSandboxOrders();
    const body = (req.body || {}) as {
      amountInRupees?: unknown;
      receipt?: unknown;
      customerName?: unknown;
      email?: unknown;
      method?: unknown;
      channel?: unknown;
      notes?: unknown;
    };

    const rawAmount = Number(body.amountInRupees);
    if (!Number.isFinite(rawAmount) || rawAmount < 1 || rawAmount > 500000) {
      res.status(400).json({ ok: false, error: 'Order amount must be between ₹1 and ₹5,00,000.' });
      return;
    }

    const amountPaise = Math.round(rawAmount * 100);
    const rawReceipt = typeof body.receipt === 'string' ? body.receipt.trim() : '';
    const receipt = (rawReceipt.replace(/[^A-Za-z0-9_#-]/g, '').slice(0, 40) || `receipt_${Date.now()}`);
    const customerName = typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 120) : 'Customer';
    const email = typeof body.email === 'string' ? body.email.trim().slice(0, 160) : '';
    const method = typeof body.method === 'string' ? body.method.trim().slice(0, 24) : 'UPI';
    const channel = body.channel === 'upi_qr' ? 'upi_qr' : 'standard';

    const cleanNotes: Record<string, string> = {
      store: 'kcross india store',
      method,
      ...(customerName ? { customer: customerName } : {}),
      ...(email && EMAIL_RE.test(email) ? { email } : {}),
    };
    if (body.notes && typeof body.notes === 'object' && !Array.isArray(body.notes)) {
      for (const [k, v] of Object.entries(body.notes as Record<string, unknown>).slice(0, 6)) {
        const cleanKey = String(k).replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 32);
        if (cleanKey && typeof v === 'string') {
          cleanNotes[cleanKey] = v.trim().slice(0, 200);
        }
      }
    }

    const creds = getValidRazorpayCredentials();
    let fallbackNotice: string | undefined;

    if (creds && creds.keyId !== failedLiveAuthKeyId) {
      try {
        const basicAuth = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64');
        const rzResp = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            amount: amountPaise,
            currency: 'INR',
            receipt,
            notes: cleanNotes,
          }),
        });

        const rzData = (await rzResp.json().catch(() => ({}))) as {
          id?: string;
          entity?: 'order';
          amount?: number;
          amount_due?: number;
          amount_paid?: number;
          attempts?: number;
          created_at?: number;
          currency?: 'INR';
          notes?: Record<string, string>;
          offer_id?: null;
          receipt?: string;
          status?: 'created' | 'attempted' | 'paid';
          error?: { description?: string };
        };

        if (rzResp.ok && rzData.id) {
          if (channel === 'upi_qr') {
            const qrToken = crypto
              .createHmac('sha256', SANDBOX_SIGNING_SECRET)
              .update(`${rzData.id}|${amountPaise}|${receipt}`)
              .digest('hex');
            pendingSandboxOrders.set(rzData.id, {
              order: {
                id: rzData.id,
                entity: 'order',
                amount: rzData.amount ?? amountPaise,
                amount_due: rzData.amount_due ?? amountPaise,
                amount_paid: rzData.amount_paid ?? 0,
                attempts: rzData.attempts ?? 0,
                created_at: rzData.created_at ?? Math.floor(Date.now() / 1000),
                currency: 'INR',
                notes: rzData.notes ?? cleanNotes,
                offer_id: null,
                receipt: rzData.receipt ?? receipt,
                status: rzData.status ?? 'created',
              },
              sandboxToken: qrToken,
              createdAtMs: Date.now(),
            });
            res.status(200).json({
              ok: true,
              mode: 'sandbox',
              keyId: null,
              order: rzData,
              sandboxToken: qrToken,
            });
            return;
          }

          res.status(200).json({
            ok: true,
            mode: 'live',
            keyId: creds.keyId,
            order: rzData,
          });
          return;
        }

        const errDesc = rzData.error?.description || '';
        if (
          rzResp.status === 401 ||
          rzResp.status === 403 ||
          rzResp.status >= 500 ||
          /authentication failed/i.test(errDesc)
        ) {
          if (rzResp.status === 401 || rzResp.status === 403 || /authentication failed/i.test(errDesc)) {
            failedLiveAuthKeyId = creds.keyId;
          }
          fallbackNotice =
            'Live Razorpay merchant keys require activation — processed via verified test mode.';
        } else {
          res.status(502).json({
            ok: false,
            error: errDesc || 'Razorpay Orders API rejected the request.',
          });
          return;
        }
      } catch {
        fallbackNotice = 'Live Razorpay gateway unreachable — processed via verified test mode.';
      }
    }

    const orderId = `order_${crypto.randomBytes(7).toString('hex').toUpperCase()}`;
    const sandboxOrder = {
      id: orderId,
      entity: 'order' as const,
      amount: amountPaise,
      amount_due: amountPaise,
      amount_paid: 0,
      attempts: 0,
      created_at: Math.floor(Date.now() / 1000),
      currency: 'INR' as const,
      notes: cleanNotes,
      offer_id: null,
      receipt,
      status: 'created' as const,
    };

    const sandboxToken = crypto
      .createHmac('sha256', SANDBOX_SIGNING_SECRET)
      .update(`${orderId}|${amountPaise}|${receipt}`)
      .digest('hex');

    pendingSandboxOrders.set(orderId, {
      order: sandboxOrder,
      sandboxToken,
      createdAtMs: Date.now(),
    });

    res.status(200).json({
      ok: true,
      mode: 'sandbox',
      keyId: null,
      order: sandboxOrder,
      sandboxToken,
      ...(fallbackNotice ? { notice: fallbackNotice } : {}),
    });
  });

  app.post('/api/payments/razorpay/verify', (req: Request, res: Response) => {
    pruneExpiredSandboxOrders();
    const body = (req.body || {}) as {
      razorpay_order_id?: unknown;
      razorpay_payment_id?: unknown;
      razorpay_signature?: unknown;
      mode?: unknown;
    };

    const orderId = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : '';
    const paymentId = typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
    const signature = typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';
    const mode = body.mode === 'live' ? 'live' : 'sandbox';

    if (
      !/^order_[A-Za-z0-9_-]+$/.test(orderId) ||
      !/^pay_[A-Za-z0-9_-]+$/.test(paymentId) ||
      !/^[a-fA-F0-9]{16,128}$/.test(signature)
    ) {
      res.status(400).json({ ok: false, verified: false, error: 'Invalid payment verification payload.' });
      return;
    }

    const creds = getValidRazorpayCredentials();
    if (mode === 'live') {
      if (!creds) {
        res.status(400).json({ ok: false, verified: false, error: 'Razorpay live verification key unavailable.' });
        return;
      }
      const expected = crypto
        .createHmac('sha256', creds.keySecret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');
      if (!timingSafeHexEqual(expected, signature)) {
        res.status(400).json({ ok: false, verified: false, error: 'Payment signature mismatch.' });
        return;
      }
      res.status(200).json({
        ok: true,
        verified: true,
        mode: 'live',
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        status: 'paid',
      });
      return;
    }

    const pending = pendingSandboxOrders.get(orderId);
    if (!pending || !timingSafeHexEqual(pending.sandboxToken, signature)) {
      res.status(400).json({ ok: false, verified: false, error: 'Sandbox payment token is invalid or expired.' });
      return;
    }

    pendingSandboxOrders.delete(orderId);
    res.status(200).json({
      ok: true,
      verified: true,
      mode: 'sandbox',
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      status: 'paid',
    });
  });

  app.post('/api/orders/notify', async (req: Request, res: Response) => {
    const body = (req.body || {}) as NotifyRequestBody;
    const orderNumber = typeof body.orderNumber === 'string' ? body.orderNumber.trim().toUpperCase().slice(0, 32) : '';
    const status = typeof body.status === 'string' ? body.status.trim() : '';
    const recipientEmail = typeof body.recipientEmail === 'string' ? body.recipientEmail.trim().slice(0, 160) : '';
    const customerName = typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 120) : 'Customer';
    const rawPaymentMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod.trim() : 'UPI';
    const paymentMethod = ALLOWED_PAYMENT_METHODS.has(rawPaymentMethod) ? rawPaymentMethod : 'UPI';
    const itemsSummary = typeof body.itemsSummary === 'string' ? stripHeaderNewlines(body.itemsSummary).slice(0, 600) : 'Beauty Order Items';
    const estimatedDelivery =
      typeof body.estimatedDelivery === 'string'
        ? stripHeaderNewlines(body.estimatedDelivery).slice(0, 140)
        : '2–4 working days';
    const total =
      typeof body.total === 'number' && Number.isFinite(body.total) && body.total >= 0 && body.total <= 500000
        ? body.total
        : 0;

    if (!orderNumber || !/^[A-Z0-9-]+$/.test(orderNumber)) {
      res.status(400).json({ error: 'Valid orderNumber is required.' });
      return;
    }
    if (!ALLOWED_STATUSES.has(status)) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }
    if (!EMAIL_RE.test(recipientEmail)) {
      res.status(400).json({ error: 'Valid recipientEmail is required.' });
      return;
    }

    const stage = STAGE_MAP[status] || 'Placed';
    const copy = buildEmailCopy({
      orderNumber,
      stage,
      customerName: customerName || 'Customer',
      total,
      paymentMethod,
      itemsSummary,
      estimatedDelivery,
    });

    const sentAt = new Date().toISOString();
    const notificationId = `NTF-${orderNumber}-${Date.now().toString(36).toUpperCase()}`;
    let deliveryChannel: 'email-api' | 'webhook' | 'automated-dispatch' = 'automated-dispatch';
    let remoteSynced = false;

    const resendKey = (process.env.RESEND_API_KEY || '').trim();
    const emailFrom = (process.env.ORDER_EMAIL_FROM || 'kcross india store <orders@kcrossindia.store>').trim();
    const webhookTargets = resolveOrderNotifyTargetUrls().filter(
      (url) => isSafeHttpsEndpoint(url) && !isSelfLoopEndpoint(url)
    );
    const primaryUrl = webhookTargets[0];
    let linkedEndpoint: string | undefined;
    if (primaryUrl) {
      try {
        const parsed = new URL(primaryUrl);
        linkedEndpoint = `${parsed.origin}${parsed.pathname}`;
      } catch {
        linkedEndpoint = undefined;
      }
    }

    if (resendKey) {
      try {
        const resp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(6000),
          body: JSON.stringify({
            from: emailFrom,
            to: [recipientEmail],
            subject: copy.subject,
            text: copy.textBody,
          }),
        });
        if (resp.ok) {
          deliveryChannel = 'email-api';
        }
      } catch {
        // Fallback safely to recorded dispatch
      }
    }

    const syncEvent =
      stage === 'Placed'
        ? 'order.created'
        : stage === 'Processing'
          ? 'order.processing'
          : stage === 'Shipped'
            ? 'order.shipped'
            : 'order.delivered';

    const forwardPayload = JSON.stringify({
      notificationId,
      event: syncEvent,
      storeName: storeSyncState.connection.storeName,
      domain: storeSyncState.connection.domain,
      currency: storeSyncState.connection.currency,
      orderNumber,
      stage,
      status,
      recipientEmail,
      customerName: customerName || 'Customer',
      total,
      paymentMethod,
      itemsSummary,
      estimatedDelivery,
      subject: copy.subject,
      previewText: copy.previewText,
      text: copy.textBody,
      sentAt,
    });

    const configuredSyncKey = getConfiguredSyncApiKey();
    const targetResults = await Promise.all(
      webhookTargets.map(async (targetUrl) => {
        try {
          const outboundHeaders: Record<string, string> = {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          };
          if (configuredSyncKey) {
            outboundHeaders['X-API-Key'] = configuredSyncKey;
            outboundHeaders.Authorization = `Bearer ${configuredSyncKey}`;
          }
          const resp = await fetch(targetUrl, {
            method: 'POST',
            headers: outboundHeaders,
            redirect: 'manual',
            signal: AbortSignal.timeout(6000),
            body: forwardPayload,
          });
          const contentType = (resp.headers.get('content-type') || '').toLowerCase();
          if (resp.ok && !contentType.includes('text/html')) {
            if (contentType.includes('application/json')) {
              const remoteJson = (await resp.json().catch(() => null)) as { ok?: boolean } | null;
              if (remoteJson && remoteJson.ok === false) {
                return { url: targetUrl, synced: false };
              }
            }
            return { url: targetUrl, synced: true };
          }
          return { url: targetUrl, synced: false };
        } catch {
          return { url: targetUrl, synced: false };
        }
      })
    );

    if (targetResults.some((item) => item.synced)) {
      remoteSynced = true;
      if (deliveryChannel === 'automated-dispatch') {
        deliveryChannel = 'webhook';
      }
    }

    appendStoreSyncLog({
      id: `wh_${Date.now().toString(36)}`,
      event: syncEvent,
      payloadSummary: `Order ${orderNumber} (${stage}) dispatched`,
      status: remoteSynced ? 'delivered' : 'queued',
      statusCode: 200,
      createdAt: sentAt,
    });

    res.status(200).json({
      ok: true,
      linkedTarget: linkedEndpoint
        ? {
            url: linkedEndpoint,
            synced: remoteSynced,
            targets: targetResults,
          }
        : undefined,
      notification: {
        id: notificationId,
        orderNumber,
        stage,
        status,
        recipientEmail,
        subject: copy.subject,
        previewText: copy.previewText,
        sentAt,
        deliveryChannel,
        ...(linkedEndpoint ? { linkedEndpoint, remoteSynced } : {}),
      },
    });
  });

  function authorizeResendAdmin(req: Request, res: Response): string | null {
    const syncKey = getConfiguredSyncApiKey();
    if (!syncKey) {
      res.status(503).json({
        ok: false,
        error: 'STORE_SYNC_API_KEY must be configured on the server to manage suppressions.',
      });
      return null;
    }
    const suppliedKey = extractRequestApiKey(req);
    if (!suppliedKey || !timingSafeHexEqual(suppliedKey, syncKey)) {
      res.status(401).json({
        ok: false,
        error: 'Invalid or missing API authorization key.',
      });
      return null;
    }
    const resendKey = sanitizeConfiguredApiKey(process.env.RESEND_API_KEY);
    if (!resendKey) {
      res.status(503).json({
        ok: false,
        error: 'RESEND_API_KEY is not configured on the server.',
      });
      return null;
    }
    return resendKey;
  }

  // Add Suppression: POST /api/resend/suppressions { email }
  app.post('/api/resend/suppressions', async (req: Request, res: Response) => {
    const resendKey = authorizeResendAdmin(req, res);
    if (!resendKey) return;

    const body = (req.body || {}) as { email?: unknown };
    const email = normalizeSuppressionEmail(body.email);
    if (!email) {
      res.status(400).json({
        ok: false,
        error: 'A valid email address is required.',
      });
      return;
    }

    try {
      const upstream = await fetch(buildResendSuppressionUrl(), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ email }),
      });
      const payload = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
      if (!upstream.ok) {
        res.status(sanitizeResendErrorStatus(upstream.status)).json({
          ok: false,
          error:
            typeof payload.message === 'string'
              ? payload.message.slice(0, 200)
              : 'Unable to add suppression in Resend.',
        });
        return;
      }
      res.status(201).json({ ok: true, data: payload });
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Failed to reach Resend suppressions API.',
      });
    }
  });

  // List Suppressions: GET /api/resend/suppressions
  app.get('/api/resend/suppressions', async (req: Request, res: Response) => {
    const resendKey = authorizeResendAdmin(req, res);
    if (!resendKey) return;

    const url = new URL(buildResendSuppressionUrl());
    const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : NaN;
    if (Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 100) {
      url.searchParams.set('limit', String(rawLimit));
    }
    const rawAfter = normalizeSuppressionIdentifier(req.query.after);
    if (rawAfter) url.searchParams.set('after', rawAfter);
    const rawBefore = normalizeSuppressionIdentifier(req.query.before);
    if (rawBefore) url.searchParams.set('before', rawBefore);

    try {
      const upstream = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${resendKey}`,
        },
        signal: AbortSignal.timeout(8000),
      });
      const payload = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
      if (!upstream.ok) {
        res.status(sanitizeResendErrorStatus(upstream.status)).json({
          ok: false,
          error:
            typeof payload.message === 'string'
              ? payload.message.slice(0, 200)
              : 'Unable to list suppressions from Resend.',
        });
        return;
      }
      res.status(200).json({ ok: true, data: payload });
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Failed to reach Resend suppressions API.',
      });
    }
  });

  // Retrieve Suppression: GET /api/resend/suppressions/:idOrEmail
  app.get('/api/resend/suppressions/:idOrEmail', async (req: Request, res: Response) => {
    const resendKey = authorizeResendAdmin(req, res);
    if (!resendKey) return;

    const identifier = normalizeSuppressionIdentifier(req.params.idOrEmail);
    if (!identifier) {
      res.status(400).json({
        ok: false,
        error: 'A valid suppression ID or email address is required.',
      });
      return;
    }

    try {
      const upstream = await fetch(buildResendSuppressionUrl(identifier), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${resendKey}`,
        },
        signal: AbortSignal.timeout(8000),
      });
      const payload = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
      if (!upstream.ok) {
        res.status(sanitizeResendErrorStatus(upstream.status)).json({
          ok: false,
          error:
            typeof payload.message === 'string'
              ? payload.message.slice(0, 200)
              : 'Unable to retrieve suppression from Resend.',
        });
        return;
      }
      res.status(200).json({ ok: true, data: payload });
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Failed to reach Resend suppressions API.',
      });
    }
  });

  const httpServer = http.createServer(app);

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const code = result.code.replace(
          /let wsTransport = createWebSocketModuleRunnerTransport\(\{[\s\S]*?pingInterval:\s*hmrTimeout\s*\}\);/,
          'const wsTransport = { async connect() {}, async disconnect() {}, send() {} };'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(code);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`kcross india store server running at http://localhost:${port}`);
  });
}

void startServer();
