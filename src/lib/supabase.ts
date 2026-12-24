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

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Reusable browser-side Supabase client.
 * Only ever use the public publishable key here — never place a service_role key
 * or database password in frontend code.
 *
 * Returns `null` when Supabase env vars are missing/invalid/placeholders so the app
 * safely falls back to its existing mock services until integration is enabled.
 */
export const supabase: SupabaseClient | null = (() => {
  if (
    isPlaceholder(supabaseUrl) ||
    !isValidHttpUrl(supabaseUrl) ||
    isPlaceholder(supabasePublishableKey)
  ) {
    return null;
  }
  try {
    return createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  } catch {
    return null;
  }
})();

/**
 * True only when valid Supabase environment variables are provided and the
 * client initialized cleanly. Prevents runtime crashes while running in demo mock mode.
 */
export const isSupabaseConfigured = supabase !== null;

export function getSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment.'
    );
  }
  return supabase;
}
