const SUPPRESSION_EMAIL_RE = /^[^\s@/?#\\]+@[^\s@/?#\\]+\.[^\s@/?#\\]{2,}$/;
const SUPPRESSION_ID_RE = /^[A-Za-z0-9_-]{4,80}$/;
const RESEND_API_BASE = 'https://api.resend.com';

export function normalizeSuppressionEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 160) return null;
  if (!SUPPRESSION_EMAIL_RE.test(trimmed)) return null;
  if (trimmed.includes('..')) return null;
  return trimmed;
}

export function normalizeSuppressionIdentifier(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 160) return null;
  if (trimmed.includes('..') || /[\\/?#\s]/.test(trimmed)) return null;
  if (SUPPRESSION_ID_RE.test(trimmed)) return trimmed;
  if (SUPPRESSION_EMAIL_RE.test(trimmed.toLowerCase())) return trimmed.toLowerCase();
  return null;
}

export function buildResendSuppressionUrl(idOrEmail?: string): string {
  if (!idOrEmail) {
    return `${RESEND_API_BASE}/suppressions`;
  }
  const normalized = normalizeSuppressionIdentifier(idOrEmail);
  if (!normalized) {
    throw new Error('Invalid suppression ID or email address.');
  }
  return `${RESEND_API_BASE}/suppressions/${encodeURIComponent(normalized)}`;
}

export function sanitizeResendErrorStatus(status: number): number {
  if (status === 400 || status === 401 || status === 403 || status === 404 || status === 409 || status === 422 || status === 429) {
    return status;
  }
  return 502;
}
