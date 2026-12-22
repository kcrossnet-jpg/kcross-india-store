import {
  createServerClient,
  parseCookieHeader,
  serializeCookieHeader,
} from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Request, Response } from 'express';
import { resolveSupabasePublicConfig, type SupabasePublicConfig } from '../../utils/supabaseConfig.ts';

export function getSupabaseServerConfig(): SupabasePublicConfig | null {
  return resolveSupabasePublicConfig({
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY: process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
}

export function createSupabaseExpressClient(
  req: Request,
  res: Response
): SupabaseClient | null {
  const config = getSupabaseServerConfig();
  if (!config) {
    return null;
  }

  return createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return parseCookieHeader(req.headers.cookie ?? '').map(({ name, value }) => ({
          name,
          value: value ?? '',
        }));
      },
      setAll(cookiesToSet) {
        const existing = res.getHeader('Set-Cookie');
        const nextCookies = Array.isArray(existing)
          ? [...existing.map(String)]
          : existing
            ? [String(existing)]
            : [];

        for (const { name, value, options } of cookiesToSet) {
          nextCookies.push(
            serializeCookieHeader(name, value, {
              ...options,
              httpOnly: true,
              secure: true,
              sameSite: 'none',
              partitioned: true,
            })
          );
        }

        if (nextCookies.length > 0) {
          res.setHeader('Set-Cookie', nextCookies);
        }
      },
    },
  });
}
