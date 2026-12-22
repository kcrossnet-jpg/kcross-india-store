export interface SupabasePublicConfig {
  url: string;
  publishableKey: string;
}

const PLACEHOLDER_RE = /^(?:your[_-]|<|\$\{|TODO|REPLACE|CHANGEME|example)/i;

export function isValidSupabaseUrl(rawUrl?: string | null): boolean {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed || PLACEHOLDER_RE.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (
      !host ||
      PLACEHOLDER_RE.test(host) ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isValidSupabasePublishableKey(rawKey?: string | null): boolean {
  const trimmed = (rawKey ?? '').trim();
  if (!trimmed || trimmed.length < 16 || PLACEHOLDER_RE.test(trimmed)) return false;
  if (/\s/.test(trimmed)) return false;
  // Never accept a secret/service_role key prefix in browser-exposed publishable config.
  if (trimmed.startsWith('sb_secret_')) return false;
  return true;
}

export function resolveSupabasePublicConfig(
  env: Record<string, string | undefined>
): SupabasePublicConfig | null {
  const url = (env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const publishableKey = (
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  if (!isValidSupabaseUrl(url) || !isValidSupabasePublishableKey(publishableKey)) {
    return null;
  }
  return { url, publishableKey };
}
