import { el, tile } from '../components/dom.js';
import { getFeed } from '../services/data/index.js';
import { session } from '../state/session.js';

export async function renderDiscover(body, { palette, go }) {
  const search = el('input', 'zt-input');
  search.type = 'search';
  search.placeholder = 'Search captions, creators, sounds';
  search.setAttribute('aria-label', 'Search videos');

  const status = el('p', 'zt-muted', 'Loading…');
  const grid = el('div', 'zt-grid');
  body.append(search, status, grid);

  let videos = [];
  try {
    ({ videos } = await getFeed({ userId: session.userId }));
  } catch {
    status.textContent = 'Could not load videos. Check your connection.';
    return;
  }

  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const list = videos
      .filter((v) => !q || [v.caption, v.handle, v.sound].some((s) => s.toLowerCase().includes(q)))
      .sort((a, b) => b.likeCount - a.likeCount);
    grid.replaceChildren(...list.map((v) => tile(v, palette, () => go('home', { focusId: v.id }))));
    status.textContent = !list.length
      ? 'No matches. Try another word.'
      : q ? `${list.length} ${list.length === 1 ? 'result' : 'results'}` : 'Trending now';
  };

  search.addEventListener('input', draw);
  draw();
}
