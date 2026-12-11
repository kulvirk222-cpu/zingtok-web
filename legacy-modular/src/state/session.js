import { currentUserId, cachedHandle } from '../services/auth.js';

const DEVICE_KEY = 'zt.deviceId';
const HANDLE_KEY = 'zt.handle';

// Used only when nobody is signed in (or Supabase is not configured).
function deviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export function cleanHandle(input) {
  const body = String(input).replace(/^@/, '').replace(/[^a-zA-Z0-9_.]/g, '').slice(0, 24);
  return body ? `@${body}` : '@you';
}

export const session = {
  get userId() {
    return currentUserId() ?? deviceId();
  },
  get signedIn() {
    return Boolean(currentUserId());
  },
  get handle() {
    return cachedHandle() ?? localStorage.getItem(HANDLE_KEY) ?? '@you';
  },
  // Signed-out handle. Signed-in handles are saved with saveHandle() in auth.js.
  setLocalHandle(input) {
    const value = cleanHandle(input);
    localStorage.setItem(HANDLE_KEY, value);
    return value;
  },
};
