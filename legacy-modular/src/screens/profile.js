import { el, tile } from '../components/dom.js';
import { listUserVideos, pendingCount } from '../services/data/index.js';
import { session, cleanHandle } from '../state/session.js';
import { saveHandle, signOut, deleteAccount, isSignedIn } from '../services/auth.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';
import { setBlockedUser } from '../services/moderation.js';
import { ensureSignedIn } from '../services/gate.js';
import { isBlocked } from '../state/blocks.js';
import { openSignIn } from './signin.js';
import { openReport } from './moderation.js';

export async function renderProfile(body, { ownerId, palette, go, toast }) {
  const id = ownerId ?? session.userId;
  const own = id === session.userId;

  const head = el('section', 'zt-profile-head');
  const avatar = el('div', 'zt-avatar-big');
  const name = el('h2', 'zt-profile-name');
  const stats = el('p', 'zt-muted');
  head.append(avatar, name, stats);
  body.append(head);

  // Someone else's profile: report and block controls. A blocked creator's posts are hidden.
  if (!own) {
    const blocked = isBlocked(id);
    const actions = el('div', 'zt-stack');
    if (blocked) {
      actions.append(el('p', 'zt-muted', 'You have blocked this account, so you will not see their posts.'));
      const unblock = el('button', 'zt-secondary', 'Unblock');
      unblock.type = 'button';
      unblock.addEventListener('click', async () => {
        try {
          await setBlockedUser(id, false);
          toast('Unblocked');
          go('profile', { ownerId: id });
        } catch {
          toast('Could not unblock. Try again.');
        }
      });
      actions.append(unblock);
      body.append(actions);
      name.textContent = 'Blocked creator';
      avatar.textContent = '?';
      return;
    }
    const report = el('button', 'zt-secondary', 'Report account');
    report.type = 'button';
    report.addEventListener('click', () =>
      openReport({ kind: 'user', targetId: id, targetOwnerId: id, label: 'account', toast }),
    );
    const block = el('button', 'zt-danger', 'Block account');
    block.type = 'button';
    block.addEventListener('click', async () => {
      try {
        await setBlockedUser(id, true);
        toast('Blocked. You will not see their content.');
        go('home', {});
      } catch {
        toast('Could not block. Try again.');
      }
    });
    actions.append(report, block);
    body.append(actions);
  }

  const sync = el('p', 'zt-muted');
  const account = el('div', 'zt-stack');
  const grid = el('div', 'zt-grid');

  if (own) {
    const row = el('div', 'zt-handle-row');
    const handleInput = el('input', 'zt-input');
    handleInput.value = session.handle;
    handleInput.maxLength = 25;
    handleInput.setAttribute('aria-label', 'Your handle');
    const save = el('button', 'zt-primary', 'Save name');
    save.type = 'button';
    save.addEventListener('click', async () => {
      const value = cleanHandle(handleInput.value);
      try {
        if (session.signedIn) await saveHandle(value);
        else session.setLocalHandle(value);
      } catch {
        toast('That name is taken or not allowed. Try another.');
        return;
      }
      handleInput.value = value;
      name.textContent = value;
      avatar.textContent = value.replace('@', '').charAt(0).toUpperCase();
      toast('Name updated');
    });
    row.append(handleInput, save);
    head.append(row);
    body.append(sync, account);
    accountButtons(account, { toast, go });
  }
  body.append(grid);

  let videos = [];
  try {
    videos = await listUserVideos(id, { userId: session.userId });
  } catch {
    stats.textContent = 'Could not load posts.';
    return;
  }

  const label = own ? session.handle : videos[0]?.handle ?? 'Creator';
  name.textContent = label;
  avatar.textContent = label.replace('@', '').charAt(0).toUpperCase() || '?';
  const likes = videos.reduce((sum, v) => sum + v.likeCount, 0);
  stats.textContent = `${videos.length} ${videos.length === 1 ? 'post' : 'posts'} · ${likes} likes`;

  if (own) {
    const n = pendingCount();
    sync.textContent = n ? `${n} ${n === 1 ? 'change' : 'changes'} waiting to sync` : 'Everything is synced';
  }

  if (!videos.length) {
    grid.append(el('p', 'zt-muted', own ? 'No posts yet. Tap + to create your first one.' : 'No posts yet.'));
    return;
  }
  grid.replaceChildren(...videos.map((v) => tile(v, palette, () => go('home', { focusId: v.id }))));
}

function accountButtons(account, { toast, go }) {
  if (!isSupabaseConfigured()) {
    account.append(el('p', 'zt-muted', 'Accounts are off in this build. Posts stay on this device.'));
    return;
  }

  if (!isSignedIn()) {
    const signIn = el('button', 'zt-primary', 'Sign in');
    signIn.type = 'button';
    signIn.addEventListener('click', () => openSignIn({ toast }));
    account.append(signIn);
    return;
  }

  const out = el('button', 'zt-secondary', 'Sign out');
  out.type = 'button';
  out.addEventListener('click', async () => {
    try {
      await signOut();
      toast('Signed out');
      go('profile');
    } catch {
      toast('Could not sign out. Try again.');
    }
  });

  // Two taps, so an accidental tap cannot delete anything.
  const del = el('button', 'zt-danger', 'Delete account');
  del.type = 'button';
  let armed = false;
  del.addEventListener('click', async () => {
    if (!ensureSignedIn(toast)) return;
    if (!armed) {
      armed = true;
      del.textContent = 'Tap again to delete everything';
      return;
    }
    del.disabled = true;
    try {
      await deleteAccount();
      toast('Account deleted');
      go('home');
    } catch {
      toast('Could not delete the account. Try again.');
      del.disabled = false;
    }
  });

  account.append(out, del);
}
