// Actions that need an account (posting, liking, commenting, reporting) call ensureSignedIn first.
// When Supabase is not configured, the app runs on-device and no sign-in is needed.
import { isSupabaseConfigured } from './supabaseClient.js';
import { isSignedIn } from './auth.js';
import { openSignIn } from '../screens/signin.js';

export function ensureSignedIn(toast) {
  if (!isSupabaseConfigured() || isSignedIn()) return true;
  openSignIn({ toast });
  return false;
}
