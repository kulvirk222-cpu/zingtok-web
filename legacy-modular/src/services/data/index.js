// The only data module screens import.
//
// Remote engines are tried in failover order. Each one is only used when its key or URL is set in
// src/config.js. If every remote engine fails, reads come from the on-device store, and writes are saved
// there and queued in the outbox to sync later. Permanently refused writes are not queued.
//
// Failover order: Supabase, Firebase, Appwrite, PocketBase, then gateway engines (Neon, Turso, CouchDB, Neo4j).
import { createRouter, notSupported, isPermanent } from '../router.js';
import { supabaseProvider } from './supabaseProvider.js';
import { supabaseModeration } from './supabaseModeration.js';
import { firebaseProvider } from './firebaseProvider.js';
import { appwriteDb } from './appwriteDb.js';
import { pocketbaseDb } from './pocketbaseDb.js';
import { gatewayDb } from './gatewayDb.js';
import { localProvider } from './localProvider.js';
import { outbox } from './outbox.js';
import { blockedIds } from '../../state/blocks.js';

const supabase = { ...supabaseProvider, ...supabaseModeration };
const firebase = {
  ...firebaseProvider,
  reportContent: notSupported('reportContent'),
  setBlock: notSupported('setBlock'),
};

const remoteProviders = [
  supabase,
  firebase,
  appwriteDb,
  pocketbaseDb,
  gatewayDb('neon'),
  gatewayDb('turso'),
  gatewayDb('couchdb'),
  gatewayDb('neo4j'),
];

const remote = createRouter('remote', remoteProviders);

// Writes: remote first. If every remote fails, save on the device and queue the change for sync.
async function write(op, args) {
  try {
    const { result, provider } = await remote.call(op, ...args);
    return { result, provider, queued: false };
  } catch (err) {
    if (isPermanent(err)) throw err; // refused for good: tell the user, do not queue
    const result = await localProvider[op](...args);
    outbox.add(op, args);
    return { result, provider: localProvider.id, queued: true };
  }
}

// Reads: remote first, on-device when no remote engine is available.
async function read(op, args) {
  try {
    return (await remote.call(op, ...args)).result;
  } catch {
    return localProvider[op](...args);
  }
}

// Posts waiting in the outbox. Shown until the server copy is confirmed.
function pendingPosts() {
  return outbox.pending('createPost').map((item) => ({
    ...item.args[0],
    likeCount: 0,
    saveCount: 0,
    commentCount: 0,
    likedByMe: false,
    savedByMe: false,
  }));
}

// Feed: posts from blocked creators are removed here, so every screen that uses the feed respects blocks.
export async function getFeed({ userId }) {
  let feed;
  try {
    const { result, provider } = await remote.call('getFeed', { userId });
    feed = { provider, videos: result.videos };
  } catch {
    const local = await localProvider.getFeed({ userId });
    feed = { provider: localProvider.id, videos: local.videos };
  }
  const blocked = blockedIds();
  const known = new Set(feed.videos.map((v) => v.id));
  const pending = pendingPosts().filter((v) => !known.has(v.id));
  return {
    provider: feed.provider,
    videos: [...pending, ...feed.videos].filter((v) => !blocked.has(v.ownerId)),
  };
}

export async function listComments(videoId) {
  const blocked = blockedIds();
  const rows = await read('listComments', [videoId]);
  return rows.filter((c) => !blocked.has(c.userId));
}

export async function listInbox(userId) {
  const blocked = blockedIds();
  const rows = await read('listInbox', [userId]);
  return rows.filter((c) => !blocked.has(c.userId));
}

export async function listUserVideos(ownerId, opts) {
  const videos = await read('listUserVideos', [ownerId, opts]);
  const known = new Set(videos.map((v) => v.id));
  const pending = pendingPosts().filter((v) => v.ownerId === ownerId && !known.has(v.id));
  return [...pending, ...videos];
}

export const setReaction = (args) => write('setReaction', [args]);
export const addComment = (comment) => write('addComment', [comment]);
export const createPost = (video) => write('createPost', [video]);
export const reportContent = (report) => write('reportContent', [report]);
export const setBlock = (args) => write('setBlock', [args]);

export const pendingCount = () => outbox.pending().length;

// Replays queued writes against the remote engines. Returns { sent, dropped }.
export const flushOutbox = () => outbox.flush((op, args) => remote.call(op, ...args));

// Pings each engine once. Run window.zingtok.health() in the browser console.
export async function healthCheck() {
  const engines = {};
  for (const p of [...remoteProviders, localProvider]) {
    if (!p.isConfigured?.() && p.id !== 'on-device') {
      engines[p.id] = 'not configured';
      continue;
    }
    try {
      await p.ping();
      engines[p.id] = 'ok';
    } catch (err) {
      engines[p.id] = `error: ${err.message}`;
    }
  }
  return { engines, router: remote.status(), pendingChanges: outbox.pending().length };
}
