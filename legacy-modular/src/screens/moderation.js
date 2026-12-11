import { el } from '../components/dom.js';
import { openSheet, closeSheet } from '../components/sheet.js';
import { REPORT_REASONS, reportTarget, setBlockedUser } from '../services/moderation.js';
import { ensureSignedIn } from '../services/gate.js';
import { session } from '../state/session.js';

// Report sheet: one tap per reason. Sending requires an account when Supabase is configured.
export function openReport({ kind, targetId, targetOwnerId, label, toast, onDone }) {
  if (!ensureSignedIn(toast)) return;
  openSheet(`Report ${label}`, (body) => {
    body.append(el('p', 'zt-muted', 'Why are you reporting this? Our team reviews every report.'));
    for (const reason of REPORT_REASONS) {
      const btn = el('button', 'zt-list-button', reason);
      btn.type = 'button';
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await reportTarget({ kind, targetId, targetOwnerId, reason });
          closeSheet();
          toast('Thanks. We will review this report.');
          onDone?.();
        } catch {
          btn.disabled = false;
          toast('Could not send the report. Try again.');
        }
      });
      body.append(btn);
    }
  });
}

// "More" menu for a video: report it, or block its creator (not offered on your own videos).
export function openMore({ video, toast, refresh }) {
  openSheet('More', (body) => {
    const report = el('button', 'zt-list-button', 'Report this video');
    report.type = 'button';
    report.addEventListener('click', () =>
      openReport({ kind: 'video', targetId: video.id, targetOwnerId: video.ownerId, label: 'video', toast, onDone: refresh }),
    );
    body.append(report);

    if (video.ownerId !== session.userId) {
      const block = el('button', 'zt-list-button zt-list-danger', `Block ${video.handle}`);
      block.type = 'button';
      block.addEventListener('click', async () => {
        try {
          await setBlockedUser(video.ownerId, true);
          closeSheet();
          toast(`${video.handle} is blocked. You will not see their content.`);
          refresh();
        } catch {
          toast('Could not block. Try again.');
        }
      });
      body.append(block);
    }
  });
}
