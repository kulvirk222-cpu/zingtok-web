import { getFeed, setReaction, flushOutbox, healthCheck } from './services/data/index.js';
import { track } from './services/analytics.js';
import { session } from './state/session.js';
import { initAuth, onAuthChange } from './services/auth.js';
import { ensureSignedIn } from './services/gate.js';
import { applyPalette, pickPalette } from './theme/tokens.js';
import { renderFeed } from './components/feed.js';
import { initSheet } from './components/sheet.js';
import { initNavigation, select } from './navigation.js';
import { openComments } from './screens/comments.js';
import { openMore } from './screens/moderation.js';
import { logConfigReport, checkConfig } from './services/configCheck.js';

const feedEl = document.getElementById('feed');
const toastEl = document.getElementById('toast');

function seasonOf(date) {
  const m = date.getMonth();
  if (m >= 5 && m <= 8) return 'monsoon';
  if (m >= 2 && m <= 4) return 'spring';
  return 'winter';
}
const palette = pickPalette({ season: seasonOf(new Date()) });

let toastTimer;
function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('is-shown');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-shown'), 2200);
}

// Runs a save. On failure, tells the user and rethrows so the feed can undo the change.
async function save(fn) {
  try {
    return await fn();
  } catch (err) {
    toast(err.permanent ? 'That action is not allowed.' : 'Could not save. Check your connection and try again.');
    throw err;
  }
}

async function refreshFeed(focusId) {
  if (!feedEl.childElementCount) feedEl.innerHTML = '<p class="zt-state">Loading videos…</p>';
  try {
    const { videos } = await getFeed({ userId: session.userId });
    renderFeed(feedEl, videos, { palette, handlers });
  } catch {
    if (!feedEl.querySelector('.zt-item')) {
      feedEl.innerHTML = '<p class="zt-state">Could not load videos. Check your connection and try again.</p>';
    } else {
      toast('Could not refresh. Showing what you had.');
    }
  }
  if (focusId) {
    document.querySelector(`.zt-item[data-id="${CSS.escape(focusId)}"]`)?.scrollIntoView({ block: 'start' });
  }
}

const handlers = {
  onLike: async (video, active) => {
    if (!ensureSignedIn(toast)) throw new Error('sign-in required');
    await save(() => setReaction({ videoId: video.id, userId: session.userId, kind: 'like', active }));
    track(active ? 'like' : 'unlike', { video: video.id });
  },
  onSave: async (video, active) => {
    if (!ensureSignedIn(toast)) throw new Error('sign-in required');
    await save(() => setReaction({ videoId: video.id, userId: session.userId, kind: 'save', active }));
    track(active ? 'save' : 'unsave', { video: video.id });
    toast(active ? 'Saved to favourites' : 'Removed from favourites');
  },
  onComment: (video, onCount) => {
    if (!ensureSignedIn(toast)) return;
    openComments({ video, toast, onCount });
  },
  onShare: async (video) => {
    track('share', { video: video.id });
    if (navigator.share) {
      try {
        await navigator.share({ title: 'ZingTok', text: video.caption, url: location.href });
      } catch {
        // The share sheet was closed. Nothing to do.
      }
    } else {
      toast('Sharing is not available in this browser');
    }
  },
  onMore: (video) => openMore({ video, toast, refresh: () => refreshFeed() }),
  onProfile: (video) => select('profile', { ownerId: video.ownerId }),
};

// Arrow keys step through the feed on desktop, unless the user is typing.
document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea')) return;
  if (e.key === 'ArrowDown') feedEl.scrollBy({ top: feedEl.clientHeight, behavior: 'smooth' });
  if (e.key === 'ArrowUp') feedEl.scrollBy({ top: -feedEl.clientHeight, behavior: 'smooth' });
});

async function boot() {
  applyPalette(document.documentElement, palette);
  logConfigReport();
  const { missingRequired } = checkConfig();
  if (missingRequired.length) toast('Setup: add your Supabase and Cloudinary keys in src/config.js');
  initNavigation({
    navEl: document.getElementById('bottom-nav'),
    screenEl: document.getElementById('screen'),
    titleEl: document.getElementById('screen-title'),
    bodyEl: document.getElementById('screen-body'),
    palette,
    toast,
    refreshFeed,
  });
  initSheet();

  // Sign-in changes (including the Google return on Android) refresh the feed.
  onAuthChange(() => refreshFeed());

  try {
    await initAuth();
  } catch {
    toast('Sign-in is unavailable right now. You can still use ZingTok on this device.');
  }
  refreshFeed();

  // Send changes saved while the backends were down.
  const syncPending = () =>
    flushOutbox()
      .then(({ sent, dropped }) => {
        if (sent) toast(`Synced ${sent} saved ${sent === 1 ? 'change' : 'changes'}`);
        if (dropped) toast(`${dropped} saved ${dropped === 1 ? 'change was' : 'changes were'} not accepted by the server.`);
      })
      .catch(() => {});
  syncPending();
  window.addEventListener('online', syncPending);

  // Debugging aid: run window.zingtok.health() in the browser console.
  window.zingtok = { health: healthCheck };
}

boot();
