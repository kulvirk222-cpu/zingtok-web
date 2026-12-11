import { el } from '../components/dom.js';
import { listInbox } from '../services/data/index.js';
import { session } from '../state/session.js';

export async function renderInbox(body) {
  const status = el('p', 'zt-muted', 'Loading…');
  const list = el('ul', 'zt-list');
  body.append(status, list);

  try {
    const items = await listInbox(session.userId);
    status.textContent = items.length ? '' : 'No comments on your posts yet. Share one to get started.';
    list.replaceChildren(
      ...items.map((c) => {
        const li = el('li', 'zt-list-item');
        li.append(el('p', 'zt-list-title', `${c.handle} commented`), el('p', 'zt-list-text', c.text));
        return li;
      }),
    );
  } catch {
    status.textContent = 'Could not load your inbox. Check your connection.';
  }
}
