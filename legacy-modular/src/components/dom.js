import { gradients } from '../theme/tokens.js';

export function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

export function formatCount(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

// CSS gradient for a post's tone (0 to 3) from the active palette.
export function toneGradient(palette, tone = 0) {
  const pairs = gradients(palette);
  const [a, b] = pairs[((tone % pairs.length) + pairs.length) % pairs.length];
  return `linear-gradient(160deg, ${a}, ${b})`;
}

// Grid tile used by Discover and Profile.
export function tile(video, palette, onClick) {
  const t = el('button', 'zt-tile');
  t.type = 'button';
  t.style.background = toneGradient(palette, video.tone);
  t.setAttribute('aria-label', `${video.handle}: ${video.caption}`);
  t.append(
    el('p', 'zt-tile-caption', video.caption),
    el('p', 'zt-tile-count', `♥ ${formatCount(video.likeCount ?? 0)}`),
  );
  t.addEventListener('click', onClick);
  return t;
}
