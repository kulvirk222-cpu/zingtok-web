import { createOps, createMemoryStore } from '../../../shared/store-ops.js';
import { SEED_VIDEOS } from '../../data/seed.js';

// The on-device engine: the same operations as the server engines, stored in localStorage.
const KEY = 'zt.local.v2';

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

const memory = createMemoryStore(load());

function persist() {
  localStorage.setItem(KEY, JSON.stringify(memory.snapshot()));
}

// First run: put the starter posts in the store so the feed is not empty.
if (!memory.snapshot().videos.length) {
  const now = Date.now();
  SEED_VIDEOS.forEach((s, i) => {
    memory.insertIgnore('videos', {
      id: s.id,
      ownerId: 'system',
      handle: s.username,
      caption: s.caption,
      sound: s.sound,
      tone: s.tone,
      src: null,
      createdAt: now - i * 3_600_000,
    });
  });
  persist();
}

const store = {
  find: (table, where, opts) => memory.find(table, where, opts),
  ping: () => memory.ping(),
  async insertIgnore(table, row) {
    await memory.insertIgnore(table, row);
    persist();
  },
  async remove(table, id) {
    await memory.remove(table, id);
    persist();
  },
};

export const localProvider = { id: 'on-device', isConfigured: () => true, ...createOps(store) };
