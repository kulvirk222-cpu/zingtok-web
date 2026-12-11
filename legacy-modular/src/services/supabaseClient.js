import { config } from '../config.js';

// One shared client for auth, database and storage, so every request carries the user's session.
const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
let clientPromise = null;

export const isSupabaseConfigured = () => Boolean(config.supabase.url && config.supabase.anonKey);

export function getSupabase() {
  if (!isSupabaseConfigured()) {
    return Promise.reject(Object.assign(new Error('Supabase is not configured'), { code: 'UNCONFIGURED' }));
  }
  clientPromise ??= import(SDK)
    .then(({ createClient }) =>
      createClient(config.supabase.url, config.supabase.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: 'pkce',
        },
      }),
    )
    .catch((err) => {
      clientPromise = null;
      throw err;
    });
  return clientPromise;
}
