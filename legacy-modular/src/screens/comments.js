import { el } from '../components/dom.js';
import { openSheet } from '../components/sheet.js';
import { addComment, listComments } from '../services/data/index.js';
import { setBlockedUser } from '../services/moderation.js';
import { ensureSignedIn } from '../services/gate.js';
import { session } from '../state/session.js';
import { openReport } from './moderation.js';

export function openComments({ video, toast, onCount }) {
  openSheet('Comments', (body) => {
    const status = el('p', 'zt-muted', 'Loading…');
    const list = el('ul', 'zt-list');

    const form = el('div', 'zt-comment-form');
    const input = el('input', 'zt-input');
    input.placeholder = 'Add a comment';
    input.maxLength = 300;
    input.setAttribute('aria-label', 'Add a comment');
    const send = el('button', 'zt-primary', 'Send');
    send.type = 'button';
    form.append(input, send);

    body.append(status, list, form);

    const render = (c) => {
      const li = el('li', 'zt-list-item');
      li.dataset.id = c.id;
      li.append(el('p', 'zt-list-title', c.handle), el('p', 'zt-list-text', c.text));

      const actions = el('div', 'zt-comment-actions');
      const report = el('button', 'zt-link', 'Report');
      report.type = 'button';
      report.addEventListener('click', () =>
        openReport({
          kind: 'comment',
          targetId: c.id,
          targetOwnerId: c.userId,
          label: 'comment',
          toast,
          onDone: () => {},
        }),
      );
      actions.append(report);

      if (c.userId !== session.userId) {
        const block = el('button', 'zt-link', `Block ${c.handle}`);
        block.type = 'button';
        block.addEventListener('click', async () => {
          try {
            await setBlockedUser(c.userId, true);
            list.querySelectorAll(`[data-user="${c.userId}"]`).forEach((n) => n.remove());
            toast(`${c.handle} is blocked`);
          } catch {
            toast('Could not block. Try again.');
          }
        });
        actions.append(block);
      }
      li.dataset.user = c.userId;
      li.append(actions);
      list.append(li);
    };

    listComments(video.id)
      .then((items) => {
        status.textContent = items.length ? '' : 'No comments yet. Start the conversation.';
        items.forEach(render);
      })
      .catch(() => {
        status.textContent = 'Could not load comments.';
      });

    const submit = async () => {
      const text = input.value.trim();
      if (!text) return;
      if (!ensureSignedIn(toast)) return;
      send.disabled = true;
      const comment = {
        id: crypto.randomUUID(),
        videoId: video.id,
        videoOwnerId: video.ownerId,
        userId: session.userId,
        handle: session.handle,
        text,
        createdAt: Date.now(),
      };
      try {
        const { queued } = await addComment(comment);
        render(comment);
        status.textContent = '';
        input.value = '';
        onCount(1);
        if (queued) toast('Saved on this device. It will sync later.');
      } catch (err) {
        toast(err.message && err.permanent ? 'That comment cannot be posted.' : 'Could not send. Try again.');
      } finally {
        send.disabled = false;
      }
    };

    send.addEventListener('click', submit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
    });
    input.focus();
  });
}
