import { config } from '../config.js';
import { getSupabase, isSupabaseConfigured } from './supabaseClient.js';

const isNative = () => Boolean(window.Capacitor?.isNativePlatform?.());
const browserPlugin = () => window.Capacitor?.Plugins?.Browser;

let user = null;
let profileHandle = null;
const listeners = new Set();

export const isSignedIn = () => Boolean(user);
export const currentUserId = () => user?.id ?? null;
export const cachedHandle = () => profileHandle;
export function onAuthChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// E.164 phone numbers: + then country code and number, 8 to 15 digits in total.
export const isPhone = (value) => /^\+[1-9]\d{7,14}$/.test(value);

async function loadProfile() {
  const sb = await getSupabase();
  const { data } = await sb.from('profiles').select('handle').eq('id', user.id).maybeSingle();
  profileHandle = data?.handle ?? null;
}

async function setUser(next) {
  user = next;
  profileHandle = null;
  if (user) await loadProfile().catch(() => {});
  listeners.forEach((fn) => fn(user));
}

// Call once at boot. Does nothing when Supabase is not configured.
export async function initAuth() {
  if (!isSupabaseConfigured()) return;
  const sb = await getSupabase();

  const { data } = await sb.auth.getSession();
  await setUser(data.session?.user ?? null);

  sb.auth.onAuthStateChange((_event, session) => {
    const next = session?.user ?? null;
    if (next?.id !== user?.id) setUser(next);
  });

  // Android: Google sign-in returns to the app through the custom URL scheme.
  window.Capacitor?.Plugins?.App?.addListener('appUrlOpen', async ({ url }) => {
    if (!url.startsWith(`${config.appScheme}:`)) return;
    const code = new URL(url).searchParams.get('code');
    if (code) {
      await sb.auth.exchangeCodeForSession(code);
      browserPlugin()?.close?.();
    }
  });
}

// Email code. Requires the Supabase "Magic Link" template to include {{ .Token }}.
export async function sendEmailCode(email) {
  const sb = await getSupabase();
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) throw error;
}

export async function verifyEmailCode(email, token) {
  const sb = await getSupabase();
  const { error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw error;
}

// Phone code (SMS). Needs an SMS provider configured in Supabase (Authentication > Phone).
export async function sendPhoneCode(phone) {
  if (!isPhone(phone)) throw new Error('Use the full number with country code, for example +919876543210.');
  const sb = await getSupabase();
  const { error } = await sb.auth.signInWithOtp({ phone, options: { shouldCreateUser: true } });
  if (error) throw error;
}

export async function verifyPhoneCode(phone, token) {
  const sb = await getSupabase();
  const { error } = await sb.auth.verifyOtp({ phone, token, type: 'sms' });
  if (error) throw error;
}

export async function signInWithGoogle() {
  const sb = await getSupabase();
  const native = isNative();
  const redirectTo = native
    ? `${config.appScheme}://callback`
    : `${window.location.origin}${window.location.pathname}`;
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: native },
  });
  if (error) throw error;
  if (native) await browserPlugin()?.open({ url: data.url });
}

export async function signOut() {
  const sb = await getSupabase();
  const { error } = await sb.auth.signOut();
  if (error) throw error;
}

export async function getAccessToken() {
  if (!isSupabaseConfigured()) return null;
  const sb = await getSupabase();
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function saveHandle(handle) {
  const sb = await getSupabase();
  const { error } = await sb.from('profiles').update({ handle }).eq('id', user.id);
  if (error) throw error;
  profileHandle = handle;
}

// Account deletion, in two steps:
//  1. Remove the user's video files through the Storage API while still signed in. Supabase blocks direct
//     deletes from storage tables, so this is the supported route, and the delete policy checks the folder.
//  2. Delete the database rows and the auth account (delete_my_account in schema.sql).
export async function deleteAccount() {
  const sb = await getSupabase();

  const { data: files, error: listError } = await sb.rpc('my_storage_paths');
  if (listError) throw listError;
  const paths = (files ?? []).map((f) => f.name);
  if (paths.length) {
    const { error: removeError } = await sb.storage.from('videos').remove(paths);
    if (removeError) throw removeError;
  }

  const { error } = await sb.rpc('delete_my_account');
  if (error) throw error;
  await sb.auth.signOut();
}
