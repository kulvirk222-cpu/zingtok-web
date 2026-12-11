import { ICONS } from './icons.js';
import { el, formatCount, toneGradient } from './dom.js';

let activeObserver = null;

export function renderFeed(container, videos, { palette, handlers = {} }) {
  activeObserver?.disconnect();
  container.replaceChildren();
  if (!videos.length) {
    container.append(el('p', 'zt-state', 'No videos yet. Tap + to post the first one.'));
    return;
  }
  for (const video of videos) container.append(buildItem(video, palette, handlers));
  activeObserver = watchActive(container);
}

function buildItem(video, palette, handlers) {
  const item = el('article', 'zt-item');
  item.dataset.id = video.id;
  item.setAttribute('aria-label', `Video by ${video.handle}`);
  item.style.background = toneGradient(palette, video.tone);

  const media = el('div', 'zt-media');
  if (video.src) {
    // src is set only when the item is current or next (see watchActive), to save data and memory.
    const player = el('video');
    player.dataset.src = video.src;
    player.loop = true;
    player.muted = true;
    player.playsInline = true;
    player.preload = 'none';
    player.setAttribute('playsinline', '');
    media.append(player);
    media.addEventListener('click', () => {
      player.muted = !player.muted;
    });
  } else {
    // Posts without a video show a colour card with glow shapes.
    media.append(el('span', 'zt-blob zt-blob-a'), el('span', 'zt-blob zt-blob-b'));
  }

  item.append(media, buildInfo(video), buildActions(video, handlers));
  return item;
}

function buildInfo(video) {
  const info = el('div', 'zt-info');
  info.append(
    el('p', 'zt-user', video.handle),
    el('p', 'zt-caption', video.caption),
    el('p', 'zt-sound', `♪ ${video.sound}`),
  );
  return info;
}

// Right column, in TikTok order: avatar, like, comment, save, share, more, sound disc.
function buildActions(video, handlers) {
  const state = {
    liked: video.likedByMe,
    saved: video.savedByMe,
    likes: video.likeCount,
    saves: video.saveCount,
    comments: video.commentCount,
  };
  const column = el('div', 'zt-actions');

  const avatar = el('button', 'zt-avatar');
  avatar.type = 'button';
  avatar.setAttribute('aria-label', `View ${video.handle} profile`);
  avatar.append(
    el('span', 'zt-avatar-letter', video.handle.replace('@', '').charAt(0).toUpperCase() || '?'),
    el('span', 'zt-follow', '+'),
  );
  avatar.addEventListener('click', () => handlers.onProfile?.(video));

  const likeBtn = action('heart', state.likes, 'Like', { toggle: true, on: state.liked });
  likeBtn.classList.add('zt-like');
  likeBtn.addEventListener('click', async () => {
    const next = !state.liked;
    state.liked = next;
    state.likes += next ? 1 : -1;
    paint(likeBtn, next, state.likes);
    try {
      await handlers.onLike?.(video, next);
    } catch {
      state.liked = !next;
      state.likes += next ? -1 : 1;
      paint(likeBtn, state.liked, state.likes);
    }
  });

  const commentBtn = action('comment', state.comments, 'Comments');
  commentBtn.addEventListener('click', () =>
    handlers.onComment?.(video, (delta) => {
      state.comments += delta;
      setCount(commentBtn, state.comments);
    }),
  );

  const saveBtn = action('save', state.saves, 'Save', { toggle: true, on: state.saved });
  saveBtn.classList.add('zt-save');
  saveBtn.addEventListener('click', async () => {
    const next = !state.saved;
    state.saved = next;
    state.saves += next ? 1 : -1;
    paint(saveBtn, next, state.saves);
    try {
      await handlers.onSave?.(video, next);
    } catch {
      state.saved = !next;
      state.saves += next ? -1 : 1;
      paint(saveBtn, state.saved, state.saves);
    }
  });

  const shareBtn = action('share', null, 'Share');
  shareBtn.addEventListener('click', () => handlers.onShare?.(video));

  const moreBtn = action('more', null, 'More options');
  moreBtn.addEventListener('click', () => handlers.onMore?.(video));

  const disc = el('div', 'zt-disc');
  disc.setAttribute('aria-hidden', 'true');
  disc.append(el('span', 'zt-disc-core'));

  column.append(avatar, likeBtn, commentBtn, saveBtn, shareBtn, moreBtn, disc);
  return column;
}

function action(iconName, count, label, { toggle = false, on = false } = {}) {
  const btn = el('button', 'zt-action');
  btn.type = 'button';
  btn.setAttribute('aria-label', label);
  if (toggle) btn.setAttribute('aria-pressed', String(on));
  if (on) btn.classList.add('is-on');
  const icon = el('span', 'zt-action-icon');
  icon.innerHTML = ICONS[iconName];
  btn.append(icon);
  if (count != null) btn.append(el('span', 'zt-count', formatCount(count)));
  return btn;
}

function paint(btn, on, count) {
  btn.classList.toggle('is-on', on);
  btn.setAttribute('aria-pressed', String(on));
  setCount(btn, count);
}

function setCount(btn, count) {
  const node = btn.querySelector('.zt-count');
  if (node) node.textContent = formatCount(count);
}

// HLS (.m3u8): native in Safari and Android WebView, otherwise hls.js from a pinned CDN build.
let hlsLoader = null;
const hlsByPlayer = new WeakMap();

async function attachSource(player) {
  if (player.dataset.loaded) return;
  player.dataset.loaded = '1';
  const src = player.dataset.src;
  if (!src.includes('.m3u8') || player.canPlayType('application/vnd.apple.mpegurl')) {
    player.src = src;
    return;
  }
  hlsLoader ??= import('https://cdn.jsdelivr.net/npm/hls.js@1.5.13/+esm').then((m) => m.default);
  const Hls = await hlsLoader;
  if (Hls.isSupported()) {
    const hls = new Hls();
    hls.loadSource(src);
    hls.attachMedia(player);
    hlsByPlayer.set(player, hls);
  } else {
    player.src = src;
  }
}

function releaseSource(player) {
  if (!player.dataset.loaded) return;
  delete player.dataset.loaded;
  hlsByPlayer.get(player)?.destroy();
  hlsByPlayer.delete(player);
  player.removeAttribute('src');
  player.load();
}

// Plays the video that is mostly on screen, preloads the next one, releases the rest, spins the disc.
function watchActive(container) {
  const items = [...container.querySelectorAll('.zt-item')];
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || entry.intersectionRatio < 0.6) continue;
        const index = items.indexOf(entry.target);
        items.forEach((item, i) => {
          const isCurrent = i === index;
          item.classList.toggle('is-active', isCurrent);
          const player = item.querySelector('video');
          if (!player) return;
          if (isCurrent) {
            attachSource(player)
              .then(() => player.play())
              .catch(() => {});
          } else if (Math.abs(i - index) === 1) {
            attachSource(player).catch(() => {});
            player.pause();
          } else {
            player.pause();
            releaseSource(player);
          }
        });
      }
    },
    { root: container, threshold: [0.6] },
  );
  items.forEach((item) => observer.observe(item));
  items[0]?.classList.add('is-active');
  return observer;
}
