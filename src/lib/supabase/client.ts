import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveSupabasePublicConfig } from '../../utils/supabaseConfig.ts';

let cachedBrowserClient: SupabaseClient | null | undefined;

export function getSupabaseBrowserConfig() {
  return resolveSupabasePublicConfig({
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  });
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseBrowserConfig() !== null;
}

export function createClient(): SupabaseClient {
  const config = getSupabaseBrowserConfig();
  if (!config) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment.'
    );
  }
  return createBrowserClient(config.url, config.publishableKey);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedBrowserClient !== undefined) {
    return cachedBrowserClient;
  }
  const config = getSupabaseBrowserConfig();
  if (!config) {
    cachedBrowserClient = null;
    return null;
  }
  cachedBrowserClient = createBrowserClient(config.url, config.publishableKey);
  return cachedBrowserClient;
}
