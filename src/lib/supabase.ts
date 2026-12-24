import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabasePublishableKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? '';

function isPlaceholder(value: string): boolean {
  return (
    value.length === 0 ||
    value.includes('YOUR_PROJECT_REF') ||
    value.includes('YOUR_SUPABASE_PUBLISHABLE_KEY')
  );
}

/**
 * True only when real Supabase environment variables are provided at build/runtime.
 * Prevents runtime crashes while running in demo mock mode.
 */
export const isSupabaseConfigured =
  Boolean(supabaseUrl) &&
  Boolean(supabasePublishableKey) &&
  !isPlaceholder(supabaseUrl) &&
  !isPlaceholder(supabasePublishableKey);

/**
 * Reusable browser-side Supabase client.
 * Only ever use the public publishable key here — never place a service_role key
 * or database password in frontend code.
 *
 * Returns `null` when Supabase env vars are missing/placeholders so the app
 * safely falls back to its existing mock services until integration is enabled.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function getSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment.'
    );
  }
  return supabase;
}
