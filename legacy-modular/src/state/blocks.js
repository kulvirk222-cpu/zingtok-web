// Blocked user ids, kept on the device so filtering works instantly and offline.
// Blocks are also sent to the server when the user is signed in (see services/moderation.js).
const KEY = 'zt.blocked';

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? [];
  } catch {
    return [];
  }
}

export const blockedIds = () => new Set(read());
export const isBlocked = (id) => blockedIds().has(id);

export function setBlockedLocal(id, on) {
  const set = blockedIds();
  if (on) set.add(id);
  else set.delete(id);
  localStorage.setItem(KEY, JSON.stringify([...set]));
}
