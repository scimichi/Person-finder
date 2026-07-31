import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { AppState } from 'react-native';

const extra = Constants.expoConfig?.extra ?? {};

/**
 * The Supabase dashboard shows several URLs on one page, and the REST endpoint
 * (`…/rest/v1/`) is the obvious-looking one. supabase-js wants the bare project
 * URL and appends its own paths, so the wrong one fails with an error that
 * points nowhere near the cause. Trim it back instead.
 */
function normalizeSupabaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/(rest|auth|storage|realtime|functions)\/v\d+$/, '')
    .replace(/\/+$/, '');
}

const supabaseUrl: string = normalizeSupabaseUrl(
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? (extra.supabaseUrl as string) ?? '',
);
const supabaseAnonKey: string = (
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
  (extra.supabaseAnonKey as string) ??
  ''
).trim();

if (!supabaseUrl || !supabaseAnonKey) {
  // Failing loudly here saves a long debugging session later — every network
  // call would otherwise fail with an opaque "Invalid URL".
  throw new Error(
    'Missing Supabase config. Copy .env.example to .env and set ' +
      'EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY, then restart with `npx expo start -c`.',
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    // No URL to parse in a native app.
    detectSessionInUrl: false,
  },
  realtime: {
    params: { eventsPerSecond: 4 },
  },
});

// Supabase refreshes tokens on a timer; that timer doesn't fire reliably while
// the app is backgrounded, so drive it off the foreground/background edge.
AppState.addEventListener('change', (state) => {
  if (state === 'active') {
    supabase.auth.startAutoRefresh();
  } else {
    supabase.auth.stopAutoRefresh();
  }
});
