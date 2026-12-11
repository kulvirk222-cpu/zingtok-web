// Reporting and blocking. A report is stored through the data layer (server, or the outbox if offline).
// A block takes effect on this device at once, and is sent to the server when the user is signed in.
import { reportContent, setBlock } from './data/index.js';
import { setBlockedLocal } from '../state/blocks.js';
import { session } from '../state/session.js';

export const REPORT_REASONS = [
  'Spam or scams',
  'Harassment or bullying',
  'Nudity or sexual content',
  'Violence or dangerous acts',
  'Hate or abuse',
  'Copyright or impersonation',
  'Something else',
];

export function reportTarget({ kind, targetId, targetOwnerId, reason }) {
  return reportContent({
    id: crypto.randomUUID(),
    kind,
    targetId,
    targetOwnerId,
    reporterId: session.userId,
    reason,
    createdAt: Date.now(),
  });
}

export async function setBlockedUser(blockedId, on = true) {
  setBlockedLocal(blockedId, on);
  if (session.signedIn) {
    await setBlock({ blockerId: session.userId, blockedId, active: on });
  }
}
