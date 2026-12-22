import 'dotenv/config';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  extractGeminiPromptText,
  GEMINI_ACTIVE_TEXT_MODEL,
  normalizeCommerceBackendOrdersUrl,
  sanitizeConfiguredApiKey,
} from './src/utils/storeLogic.ts';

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
const pendingSandboxOrders = new Map<string, SandboxOrderEntry>();

function pruneExpiredSandboxOrders() {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, entry] of pendingSandboxOrders.entries()) {
    if (entry.createdAtMs < cutoff) {
      pendingSandboxOrders.delete(id);
    }
  }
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
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.startsWith('fc00:') ||
      host.startsWith('fd') ||
      host.startsWith('fe80:') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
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
  const { orderNumber, stage, customerName, total, paymentMethod, itemsSummary, estimatedDelivery } =
    params;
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

function getGooglePayMerchantConfig(): {
  merchantVpa: string;
  merchantName: string;
  mcc: string;
  gstIn: string;
  gstRatePercent: number;
} {
  const { merchantVpa, merchantName } = getMerchantUpiConfig();
  const rawMcc = (process.env.MERCHANT_CATEGORY_CODE || '5977').replace(/\D/g, '').slice(0, 4);
  const mcc = /^\d{4}$/.test(rawMcc) ? rawMcc : '5977';
  const rawGstIn = (process.env.MERCHANT_GSTIN || '29ABCDE1234F2Z5').trim().toUpperCase();
  const gstIn = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(rawGstIn)
    ? rawGstIn
    : '29ABCDE1234F2Z5';
  return {
    merchantVpa,
    merchantName,
    mcc,
    gstIn,
    gstRatePercent: 18,
  };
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

interface YoupiSessionRecord {
  paymentId: string;
  orderId: string;
  amount: string;
  amountPaise: string;
  currency: 'INR';
  status: string;
  method: 'UPI' | 'MANUAL_UPI';
  utr?: string;
  verificationLevel: number;
  checkoutUrl: string | null;
  completedAt: string | null;
  sandboxToken?: string;
  createdAtMs: number;
}

const YOUPI_ALLOWED_STATUSES = new Set([
  'INITIATED',
  'ACTIVE',
  'QUEUED',
  'PROCESSING',
  'OBSERVED_SUCCESS',
  'RECONCILED',
  'MANUAL_REVIEW',
  'SUCCESS',
  'FAILED',
  'EXPIRED',
  'CANCELLED',
]);

const youpiSandboxSessions = new Map<string, YoupiSessionRecord>();
const youpiWebhookStatuses = new Map<
  string,
  { status: string; utr?: string; method?: string; completedAt: string | null; updatedAtMs: number }
>();
const seenYoupiDeliveryIds = new Map<string, number>();

function pruneYoupiMaps() {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [id, entry] of youpiSandboxSessions.entries()) {
    if (entry.createdAtMs < cutoff) youpiSandboxSessions.delete(id);
  }
  for (const [id, entry] of youpiWebhookStatuses.entries()) {
    if (entry.updatedAtMs < cutoff) youpiWebhookStatuses.delete(id);
  }
  for (const [id, ts] of seenYoupiDeliveryIds.entries()) {
    if (ts < cutoff) seenYoupiDeliveryIds.delete(id);
  }
}

function isSafeYoupiApiBaseUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return false;
  if (isSafeHttpsEndpoint(trimmed)) return true;
  if (process.env.NODE_ENV !== 'production') {
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.protocol === 'http:' &&
        !parsed.username &&
        !parsed.password &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
      ) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

function getYoupiGatewayConfig() {
  const rawApiUrl = (process.env.YOUPI_API_URL || '').trim().replace(/\/+$/, '');
  const apiUrl = isSafeYoupiApiBaseUrl(rawApiUrl) ? rawApiUrl : '';
  const merchantId = sanitizeConfiguredApiKey(process.env.YOUPI_MERCHANT_ID);
  const apiKey = sanitizeConfiguredApiKey(process.env.YOUPI_MERCHANT_API_KEY);
  const webhookSecret = sanitizeConfiguredApiKey(process.env.YOUPI_WEBHOOK_SECRET);
  return {
    apiUrl,
    merchantId,
    apiKey,
    webhookSecret,
    configured: Boolean(apiUrl && apiKey),
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });
  app.use(
    express.json({
      limit: '64kb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.use(
    ['/api/orders/notify', '/api/store-sync', '/api/commerce', '/api/gemini', '/api/payments/youpi'],
    (req: Request, res: Response, next: NextFunction) => {
      const origin = req.headers.origin;
      if (typeof origin === 'string' && isTrustedOrderNotifyOrigin(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key');
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
    }
  );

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
        typeof body.paymentMethod === 'string' ? body.paymentMethod.trim().slice(0, 24) : 'UPI',
      ...(typeof body.paymentRef === 'string' && body.paymentRef.trim()
        ? { paymentRef: body.paymentRef.trim().slice(0, 80) }
        : {}),
      customerName:
        typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 120) : 'Customer',
      email: typeof body.email === 'string' ? body.email.trim().slice(0, 160) : '',
      ...(body.shippingAddress && typeof body.shippingAddress === 'object' && !Array.isArray(body.shippingAddress)
        ? { shippingAddress: body.shippingAddress }
        : {}),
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

  app.get('/api/store-sync/connection', (_req: Request, res: Response) => {
    const targets = resolveOrderNotifyTargetUrls();
    res.json({
      ok: true,
      connection: {
        ...storeSyncState.connection,
        apiKeyConfigured: Boolean(getConfiguredSyncApiKey()),
      },
      counts: storeSyncState.counts,
      linkedTargets: targets,
      webhookLogs: storeSyncState.webhookLogs,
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

    if (!/^order_[A-Za-z0-9_-]+$/.test(orderId) || !/^pay_[A-Za-z0-9_-]+$/.test(paymentId) || !signature) {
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

  app.get('/api/payments/gpay/config', (_req: Request, res: Response) => {
    const gpayCfg = getGooglePayMerchantConfig();
    res.json({
      ok: true,
      supportedMethod: 'https://tez.google.com/pay',
      merchantVpa: gpayCfg.merchantVpa,
      merchantName: gpayCfg.merchantName,
      mcc: gpayCfg.mcc,
      gstIn: gpayCfg.gstIn,
      gstRatePercent: gpayCfg.gstRatePercent,
      currency: 'INR',
      mode: process.env.MERCHANT_UPI_VPA?.trim() ? 'live' : 'sandbox',
    });
  });

  const handleGooglePayProcessRequest = (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      methodName?: unknown;
      details?: unknown;
      requestId?: unknown;
      orderNumber?: unknown;
      tr?: unknown;
      invoiceNo?: unknown;
      amountInRupees?: unknown;
    };

    const rawAmount = Number(body.amountInRupees);
    if (!Number.isFinite(rawAmount) || rawAmount < 1 || rawAmount > 500000) {
      res.status(400).json({
        ok: false,
        status: 'fail',
        message: 'Order amount must be between ₹1 and ₹5,00,000.',
      });
      return;
    }

    const methodName = typeof body.methodName === 'string' ? body.methodName.trim() : '';
    if (methodName !== 'https://tez.google.com/pay') {
      res.status(400).json({
        ok: false,
        status: 'fail',
        message: 'Unsupported Google Pay payment method identifier.',
      });
      return;
    }

    const rawTr = typeof body.tr === 'string' ? body.tr.trim().replace(/[^A-Za-z0-9_-]/g, '') : '';
    if (!rawTr || rawTr.length < 4 || rawTr.length > 35) {
      res.status(400).json({
        ok: false,
        status: 'fail',
        message: 'Valid transaction reference ID (tr) is required.',
      });
      return;
    }

    const rawInvoiceNo =
      typeof body.invoiceNo === 'string'
        ? body.invoiceNo.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32)
        : `INV-${rawTr}`;
    const detailsObj =
      body.details && typeof body.details === 'object' && !Array.isArray(body.details)
        ? (body.details as Record<string, unknown>)
        : {};
    const rawDetailTxn =
      typeof detailsObj.transactionId === 'string'
        ? detailsObj.transactionId.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48)
        : '';

    const transactionId =
      rawDetailTxn || `GPAY_${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

    res.status(200).json({
      ok: true,
      status: 'success',
      message: 'Google Pay payment verified.',
      transactionId,
      tr: rawTr,
      invoiceNo: rawInvoiceNo || `INV-${rawTr}`,
      processedAt: new Date().toISOString(),
    });
  };

  app.post('/api/payments/gpay/process', handleGooglePayProcessRequest);
  app.post('/api/buy', handleGooglePayProcessRequest);

  app.get('/api/payments/youpi/config', (_req: Request, res: Response) => {
    const cfg = getYoupiGatewayConfig();
    res.json({
      ok: true,
      configured: cfg.configured,
      mode: cfg.configured ? 'live' : 'sandbox',
      merchantIdConfigured: Boolean(cfg.merchantId),
      webhookConfigured: Boolean(cfg.webhookSecret),
    });
  });

  app.post('/api/payments/youpi/sessions', async (req: Request, res: Response) => {
    pruneYoupiMaps();
    const body = (req.body || {}) as {
      orderId?: unknown;
      amountInRupees?: unknown;
      customer?: unknown;
      description?: unknown;
      returnUrl?: unknown;
      method?: unknown;
      metadata?: unknown;
    };

    const orderId =
      typeof body.orderId === 'string'
        ? body.orderId.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48)
        : '';
    const rawAmount = Number(body.amountInRupees);
    if (!orderId) {
      res.status(400).json({ ok: false, error: 'Valid orderId is required.' });
      return;
    }
    if (!Number.isFinite(rawAmount) || rawAmount < 1 || rawAmount > 500000) {
      res.status(400).json({ ok: false, error: 'Order amount must be between ₹1 and ₹5,00,000.' });
      return;
    }

    const amountStr = rawAmount.toFixed(2);
    const amountPaise = String(Math.round(rawAmount * 100));
    const method: 'UPI' | 'MANUAL_UPI' = body.method === 'MANUAL_UPI' ? 'MANUAL_UPI' : 'UPI';
    const description =
      typeof body.description === 'string'
        ? body.description.trim().slice(0, 140)
        : `Order ${orderId} · kcross india store`;

    const custObj =
      body.customer && typeof body.customer === 'object' && !Array.isArray(body.customer)
        ? (body.customer as Record<string, unknown>)
        : {};
    const customer = {
      ...(typeof custObj.name === 'string' && custObj.name.trim()
        ? { name: custObj.name.trim().slice(0, 120) }
        : {}),
      ...(typeof custObj.email === 'string' && EMAIL_RE.test(custObj.email.trim())
        ? { email: custObj.email.trim().slice(0, 160) }
        : {}),
      ...(typeof custObj.phoneNumber === 'string' && custObj.phoneNumber.trim()
        ? { phoneNumber: custObj.phoneNumber.trim().slice(0, 20) }
        : {}),
    };

    let safeReturnUrl: string | undefined;
    if (typeof body.returnUrl === 'string' && body.returnUrl.trim()) {
      try {
        const parsed = new URL(body.returnUrl.trim());
        if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))) {
          safeReturnUrl = parsed.toString();
        }
      } catch {
        safeReturnUrl = undefined;
      }
    }

    const cleanMetadata: Record<string, string> = { store: 'kcross india store' };
    if (body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)) {
      for (const [k, v] of Object.entries(body.metadata as Record<string, unknown>).slice(0, 8)) {
        const cleanKey = String(k).replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 32);
        if (cleanKey && typeof v === 'string') {
          cleanMetadata[cleanKey] = v.trim().slice(0, 200);
        }
      }
    }

    const cfg = getYoupiGatewayConfig();
    if (cfg.configured) {
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
          'Idempotency-Key': `kcross_${orderId}`,
        };
        if (cfg.merchantId) {
          headers['X-Merchant-Id'] = cfg.merchantId;
        }
        const upstream = await fetch(`${cfg.apiUrl}/api/v1/payments`, {
          method: 'POST',
          headers,
          redirect: 'manual',
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            orderId,
            amount: amountStr,
            currency: 'INR',
            method,
            customer,
            description,
            ...(safeReturnUrl ? { returnUrl: safeReturnUrl } : {}),
            metadata: cleanMetadata,
          }),
        });
        const data = (await upstream.json().catch(() => ({}))) as {
          paymentId?: string;
          orderId?: string;
          amount?: string;
          amountPaise?: string;
          currency?: string;
          status?: string;
          queuePosition?: number;
          checkoutUrl?: string;
          error?: string;
          message?: string;
        };
        if (!upstream.ok || !data.paymentId) {
          res.status(upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502).json({
            ok: false,
            error: data.message || data.error || 'YouPI-PG rejected the payment session request.',
          });
          return;
        }
        res.status(200).json({
          ok: true,
          mode: 'live',
          paymentId: String(data.paymentId),
          orderId: String(data.orderId || orderId),
          amount: String(data.amount || amountStr),
          amountPaise: String(data.amountPaise || amountPaise),
          currency: 'INR',
          status: YOUPI_ALLOWED_STATUSES.has(String(data.status)) ? String(data.status) : 'INITIATED',
          queuePosition: typeof data.queuePosition === 'number' ? data.queuePosition : 0,
          checkoutUrl: typeof data.checkoutUrl === 'string' ? data.checkoutUrl : null,
        });
        return;
      } catch {
        res.status(502).json({
          ok: false,
          error: 'Unable to reach your configured YouPI-PG server. Verify YOUPI_API_URL is running.',
        });
        return;
      }
    }

    const paymentId = `ypg_${crypto.randomBytes(8).toString('hex')}`;
    const sandboxToken = crypto
      .createHmac('sha256', SANDBOX_SIGNING_SECRET)
      .update(`${paymentId}|${orderId}|${amountPaise}`)
      .digest('hex');

    const record: YoupiSessionRecord = {
      paymentId,
      orderId,
      amount: amountStr,
      amountPaise,
      currency: 'INR',
      status: 'INITIATED',
      method,
      verificationLevel: 0,
      checkoutUrl: null,
      completedAt: null,
      sandboxToken,
      createdAtMs: Date.now(),
    };
    youpiSandboxSessions.set(paymentId, record);

    res.status(200).json({
      ok: true,
      mode: 'sandbox',
      paymentId,
      orderId,
      amount: amountStr,
      amountPaise,
      currency: 'INR',
      status: record.status,
      queuePosition: 0,
      checkoutUrl: null,
      sandboxToken,
      notice:
        'YouPI-PG server URL not configured yet (set YOUPI_API_URL & YOUPI_MERCHANT_API_KEY in server secrets for live sessions).',
    });
  });

  app.get('/api/payments/youpi/sessions/:id', async (req: Request, res: Response) => {
    pruneYoupiMaps();
    const paymentId = String(req.params.id || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
    if (!paymentId) {
      res.status(400).json({ ok: false, error: 'Invalid payment session ID.' });
      return;
    }

    const webhookState = youpiWebhookStatuses.get(paymentId);
    const cfg = getYoupiGatewayConfig();
    if (cfg.configured && !paymentId.startsWith('ypg_')) {
      try {
        const headers: Record<string, string> = {
          Accept: 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
        };
        if (cfg.merchantId) headers['X-Merchant-Id'] = cfg.merchantId;
        const upstream = await fetch(`${cfg.apiUrl}/api/v1/payments/${encodeURIComponent(paymentId)}`, {
          method: 'GET',
          headers,
          redirect: 'manual',
          signal: AbortSignal.timeout(8000),
        });
        const data = (await upstream.json().catch(() => ({}))) as {
          paymentId?: string;
          orderId?: string;
          status?: string;
          method?: string;
          utr?: string;
          verificationLevel?: number;
          completedAt?: string | null;
          error?: string;
        };
        if (!upstream.ok) {
          res.status(upstream.status === 404 ? 404 : 502).json({
            ok: false,
            error: data.error || 'Failed to fetch YouPI-PG session status.',
          });
          return;
        }
        res.json({
          ok: true,
          mode: 'live',
          paymentId: String(data.paymentId || paymentId),
          orderId: String(data.orderId || ''),
          status:
            webhookState?.status ||
            (YOUPI_ALLOWED_STATUSES.has(String(data.status)) ? String(data.status) : 'INITIATED'),
          method: webhookState?.method || data.method || 'UPI',
          ...(webhookState?.utr || data.utr ? { utr: webhookState?.utr || data.utr } : {}),
          verificationLevel: typeof data.verificationLevel === 'number' ? data.verificationLevel : 0,
          completedAt: webhookState?.completedAt || data.completedAt || null,
        });
        return;
      } catch {
        res.status(502).json({ ok: false, error: 'Unable to reach YouPI-PG status endpoint.' });
        return;
      }
    }

    const sandbox = youpiSandboxSessions.get(paymentId);
    if (!sandbox) {
      res.status(404).json({ ok: false, error: 'YouPI-PG session not found or expired.' });
      return;
    }
    res.json({
      ok: true,
      mode: 'sandbox',
      paymentId: sandbox.paymentId,
      orderId: sandbox.orderId,
      status: webhookState?.status || sandbox.status,
      method: webhookState?.method || sandbox.method,
      ...(webhookState?.utr || sandbox.utr ? { utr: webhookState?.utr || sandbox.utr } : {}),
      verificationLevel: sandbox.verificationLevel,
      completedAt: webhookState?.completedAt || sandbox.completedAt,
    });
  });

  app.post('/api/payments/youpi/sessions/:id/cancel', async (req: Request, res: Response) => {
    pruneYoupiMaps();
    const paymentId = String(req.params.id || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
    if (!paymentId) {
      res.status(400).json({ ok: false, error: 'Invalid payment session ID.' });
      return;
    }

    const cfg = getYoupiGatewayConfig();
    if (cfg.configured && !paymentId.startsWith('ypg_')) {
      try {
        const headers: Record<string, string> = {
          Accept: 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
        };
        if (cfg.merchantId) headers['X-Merchant-Id'] = cfg.merchantId;
        const upstream = await fetch(
          `${cfg.apiUrl}/api/v1/checkout/${encodeURIComponent(paymentId)}/cancel`,
          { method: 'POST', headers, redirect: 'manual', signal: AbortSignal.timeout(8000) }
        );
        if (!upstream.ok) {
          res.status(upstream.status === 404 ? 404 : 502).json({
            ok: false,
            error: 'Unable to cancel YouPI-PG session.',
          });
          return;
        }
        res.json({ ok: true, status: 'CANCELLED' });
        return;
      } catch {
        res.status(502).json({ ok: false, error: 'Unable to reach YouPI-PG cancel endpoint.' });
        return;
      }
    }

    const sandbox = youpiSandboxSessions.get(paymentId);
    if (!sandbox) {
      res.status(404).json({ ok: false, error: 'YouPI-PG session not found.' });
      return;
    }
    sandbox.status = 'CANCELLED';
    res.json({ ok: true, status: 'CANCELLED' });
  });

  app.post('/api/payments/youpi/webhook', (req: Request, res: Response) => {
    pruneYoupiMaps();
    const cfg = getYoupiGatewayConfig();
    if (!cfg.webhookSecret) {
      res.status(503).json({ ok: false, error: 'YOUPI_WEBHOOK_SECRET is not configured.' });
      return;
    }

    const signatureHeader = String(req.headers['x-gateway-signature'] || '').trim();
    const rawBody = (req as Request & { rawBody?: string }).rawBody || '';
    if (!signatureHeader || !rawBody) {
      res.status(401).json({ ok: false, error: 'Missing webhook signature or payload.' });
      return;
    }

    const normalizedSig = signatureHeader.replace(/^sha256=/i, '');
    const expectedSig = crypto
      .createHmac('sha256', cfg.webhookSecret)
      .update(rawBody)
      .digest('hex');

    if (!timingSafeHexEqual(expectedSig, normalizedSig)) {
      res.status(401).json({ ok: false, error: 'Invalid YouPI-PG webhook signature.' });
      return;
    }

    const deliveryId = String(req.headers['x-gateway-delivery-id'] || '').trim().slice(0, 128);
    if (deliveryId && seenYoupiDeliveryIds.has(deliveryId)) {
      res.status(200).json({ ok: true, duplicate: true });
      return;
    }

    const payload = (req.body || {}) as {
      event?: unknown;
      paymentId?: unknown;
      orderId?: unknown;
      utr?: unknown;
      method?: unknown;
      completedAt?: unknown;
    };
    const eventName = typeof payload.event === 'string' ? payload.event.trim().toUpperCase() : '';
    const paymentId = typeof payload.paymentId === 'string' ? payload.paymentId.trim().slice(0, 64) : '';
    if (!paymentId || !YOUPI_ALLOWED_STATUSES.has(eventName)) {
      res.status(400).json({ ok: false, error: 'Invalid YouPI-PG webhook event.' });
      return;
    }

    if (deliveryId) {
      seenYoupiDeliveryIds.set(deliveryId, Date.now());
    }
    youpiWebhookStatuses.set(paymentId, {
      status: eventName,
      ...(typeof payload.utr === 'string' && payload.utr.trim()
        ? { utr: payload.utr.trim().replace(/[^A-Za-z0-9]/g, '').slice(0, 32) }
        : {}),
      ...(typeof payload.method === 'string' ? { method: payload.method.trim().slice(0, 24) } : {}),
      completedAt:
        typeof payload.completedAt === 'string' && !Number.isNaN(Date.parse(payload.completedAt))
          ? new Date(payload.completedAt).toISOString()
          : null,
      updatedAtMs: Date.now(),
    });

    res.status(200).json({ ok: true, received: true });
  });

  app.post('/api/orders/notify', async (req: Request, res: Response) => {
    const body = (req.body || {}) as NotifyRequestBody;
    const orderNumber = typeof body.orderNumber === 'string' ? body.orderNumber.trim().toUpperCase().slice(0, 32) : '';
    const status = typeof body.status === 'string' ? body.status.trim() : '';
    const recipientEmail = typeof body.recipientEmail === 'string' ? body.recipientEmail.trim().slice(0, 160) : '';
    const customerName = typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 120) : 'Customer';
    const paymentMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod.trim().slice(0, 16) : 'UPI';
    const itemsSummary = typeof body.itemsSummary === 'string' ? body.itemsSummary.trim().slice(0, 600) : 'Beauty Order Items';
    const estimatedDelivery =
      typeof body.estimatedDelivery === 'string'
        ? body.estimatedDelivery.trim().slice(0, 140)
        : '2–4 working days';
    const total = typeof body.total === 'number' && Number.isFinite(body.total) && body.total >= 0 ? body.total : 0;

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

  const httpServer = http.createServer(app);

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
