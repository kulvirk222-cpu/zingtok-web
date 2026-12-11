// Tests the browser-side failover rules and offline behaviour. Uses an in-memory localStorage stand-in.
// Run:  node --test tests/
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
};

const { createRouter, notSupported, isPermanent } = await import('../src/services/router.js');
const { outbox } = await import('../src/services/data/outbox.js');
const data = await import('../src/services/data/index.js');
const { setBlockedLocal, isBlocked } = await import('../src/state/blocks.js');
const { session } = await import('../src/state/session.js');

describe('router error rules', () => {
  test('unsupported operations are skipped without counting as failures', async () => {
    const router = createRouter('t', [
      { id: 'a', setBlock: notSupported('setBlock') },
      { id: 'b', setBlock: async () => 'from b' },
    ]);
    const out = await router.call('setBlock');
    assert.equal(out.provider, 'b');
    assert.equal(router.status()[0].failures, 0);
  });

  test('permanent errors stop failover at once', async () => {
    let backupCalled = false;
    const router = createRouter('t', [
      { id: 'a', write: async () => { throw Object.assign(new Error('denied'), { code: '42501' }); } },
      { id: 'b', write: async () => { backupCalled = true; return 'ok'; } },
    ]);
    await assert.rejects(router.call('write'), (e) => e.code === '42501');
    assert.equal(backupCalled, false);
  });

  test('retriable failures fall through to the next provider', async () => {
    const router = createRouter('t', [
      { id: 'a', read: async () => { throw new Error('timeout'); } },
      { id: 'b', read: async () => 'backup answer' },
    ]);
    const out = await router.call('read');
    assert.equal(out.result, 'backup answer');
    assert.equal(out.provider, 'b');
  });

  test('a provider is skipped for a cooldown after repeated failures', async () => {
    let calls = 0;
    const router = createRouter('t', [
      { id: 'a', read: async () => { calls += 1; throw new Error('down'); } },
      { id: 'b', read: async () => 'ok' },
    ]);
    for (let i = 0; i < 5; i += 1) await router.call('read');
    assert.equal(calls, 3, 'provider a is tried 3 times, then skipped');
    assert.ok(router.status()[0].skipUntil > Date.now());
  });

  test('a provider that is not configured is never called', async () => {
    let called = false;
    const router = createRouter('t', [
      { id: 'a', isConfigured: () => false, read: async () => { called = true; } },
      { id: 'b', isConfigured: () => true, read: async () => 'b' },
    ]);
    await router.call('read');
    assert.equal(called, false);
  });

  test('isPermanent recognises refusals and bad input', () => {
    assert.equal(isPermanent({ code: '42501' }), true);
    assert.equal(isPermanent({ status: 401 }), true);
    assert.equal(isPermanent({ status: 400 }), true);
    assert.equal(isPermanent({ status: 502 }), false);
    assert.equal(isPermanent(new Error('network')), false);
  });
});

describe('outbox replay', () => {
  beforeEach(() => storage.clear());

  test('a temporary failure keeps the item and everything after it, in order', async () => {
    outbox.add('setReaction', [{ n: 1 }]);
    outbox.add('addComment', [{ n: 2 }]);
    const { sent, dropped } = await outbox.flush(async () => {
      throw new Error('still offline');
    });
    assert.deepEqual({ sent, dropped }, { sent: 0, dropped: 0 });
    assert.equal(outbox.pending().length, 2);
  });

  test('a permanently refused item is dropped so it cannot block the queue', async () => {
    outbox.add('createPost', [{ bad: true }]);
    outbox.add('setReaction', [{ good: true }]);
    const { sent, dropped } = await outbox.flush(async (op) => {
      if (op === 'createPost') throw Object.assign(new Error('invalid'), { status: 400 });
    });
    assert.deepEqual({ sent, dropped }, { sent: 1, dropped: 1 });
    assert.equal(outbox.pending().length, 0);
  });
});

describe('offline writes and block filtering', () => {
  beforeEach(() => storage.clear());

  test('a post made offline is queued and shows in the feed at once', async () => {
    const result = await data.createPost({
      id: 'off-1', ownerId: session.userId, handle: '@me', caption: 'made offline', tone: 0, src: null, createdAt: Date.now(),
    });
    assert.equal(result.queued, true);
    assert.equal(data.pendingCount(), 1);
    const feed = await data.getFeed({ userId: session.userId });
    assert.ok(feed.videos.some((v) => v.id === 'off-1'), 'pending post is visible');
  });

  test('a like made offline counts in the feed', async () => {
    await data.setReaction({ videoId: 'v1', userId: session.userId, kind: 'like', active: true });
    const v1 = (await data.getFeed({ userId: session.userId })).videos.find((v) => v.id === 'v1');
    assert.equal(v1.likedByMe, true);
    assert.equal(v1.likeCount, 1);
  });

  test('posts from a blocked creator disappear from the feed and comments, and come back on unblock', async () => {
    await data.createPost({ id: 'blk-1', ownerId: 'creatorX', handle: '@x', caption: 'x', tone: 0, src: null, createdAt: Date.now() });
    await data.addComment({ id: 'blk-c1', videoId: 'v2', videoOwnerId: 'system', userId: 'creatorX', handle: '@x', text: 'hi', createdAt: Date.now() });

    setBlockedLocal('creatorX', true);
    assert.equal(isBlocked('creatorX'), true);
    const feed = await data.getFeed({ userId: session.userId });
    assert.equal(feed.videos.some((v) => v.ownerId === 'creatorX'), false);
    const comments = await data.listComments('v2');
    assert.equal(comments.some((c) => c.userId === 'creatorX'), false);

    setBlockedLocal('creatorX', false);
    const again = await data.getFeed({ userId: session.userId });
    assert.equal(again.videos.some((v) => v.ownerId === 'creatorX'), true);
  });

  test('a report is queued when offline', async () => {
    const r = await data.reportContent({
      id: 'rep-1', kind: 'video', targetId: 'v1', targetOwnerId: 'system', reporterId: session.userId, reason: 'Spam or scams', createdAt: Date.now(),
    });
    assert.equal(r.queued, true);
    assert.equal(data.pendingCount(), 1);
  });

  test('invalid input is refused and is not queued', async () => {
    await assert.rejects(
      data.createPost({ id: 'bad-1', ownerId: session.userId, handle: '@me', caption: 'x', src: 'http://insecure.test/v.mp4' }),
      (e) => e.permanent === true,
    );
    assert.equal(data.pendingCount(), 0);
  });

  test('the seeded starter posts are present on first run', async () => {
    const feed = await data.getFeed({ userId: session.userId });
    assert.ok(feed.videos.length >= 5);
  });
});
