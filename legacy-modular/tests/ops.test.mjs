// Runs the same behaviour checks on every store: in-memory, SQLite (node:sqlite) and Postgres (pg).
// Run:  node --test tests/
// Postgres runs only when PG_URL is set (e.g. PG_URL=postgresql://user:pass@host/db). SQLite needs Node 22.5+.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createOps, createMemoryStore, createSqlStore } from '../shared/store-ops.js';

const SCHEMA = readFileSync(new URL('../backend/sql/portable-schema.sql', import.meta.url), 'utf8');

async function suite(label, makeOps) {
  describe(`ops on ${label}`, () => {
    test('feed shows counts, and likes toggle on and off', async () => {
      const ops = await makeOps();
      await ops.createPost({ id: 'p1', ownerId: 'userA', handle: '@a', caption: 'hello', tone: 1, createdAt: 1000 });
      await ops.setReaction({ videoId: 'p1', userId: 'userB', kind: 'like', active: true });
      await ops.setReaction({ videoId: 'p1', userId: 'userB', kind: 'like', active: true }); // duplicate is harmless
      let feed = (await ops.getFeed({ userId: 'userB' })).videos.find((v) => v.id === 'p1');
      assert.equal(feed.likeCount, 1);
      assert.equal(feed.likedByMe, true);
      await ops.setReaction({ videoId: 'p1', userId: 'userB', kind: 'like', active: false });
      feed = (await ops.getFeed({ userId: 'userB' })).videos.find((v) => v.id === 'p1');
      assert.equal(feed.likeCount, 0);
      assert.equal(feed.likedByMe, false);
    });

    test('saves and comments are counted per video', async () => {
      const ops = await makeOps();
      await ops.createPost({ id: 'p2', ownerId: 'userA', handle: '@a', caption: 'c', createdAt: 2000 });
      await ops.setReaction({ videoId: 'p2', userId: 'userC', kind: 'save', active: true });
      await ops.addComment({ id: 'c1', videoId: 'p2', videoOwnerId: 'userA', userId: 'userB', handle: '@b', text: 'nice', createdAt: 2100 });
      const v = (await ops.getFeed({ userId: 'userC' })).videos.find((x) => x.id === 'p2');
      assert.equal(v.saveCount, 1);
      assert.equal(v.commentCount, 1);
      assert.equal(v.savedByMe, true);
    });

    test('feed is newest first', async () => {
      const ops = await makeOps();
      await ops.createPost({ id: 'old', ownerId: 'userA', handle: '@a', caption: 'old', createdAt: 100 });
      await ops.createPost({ id: 'new', ownerId: 'userA', handle: '@a', caption: 'new', createdAt: 900 });
      const ids = (await ops.getFeed({})).videos.map((v) => v.id);
      assert.ok(ids.indexOf('new') < ids.indexOf('old'));
    });

    test('inbox shows comments on my videos from other people only', async () => {
      const ops = await makeOps();
      await ops.createPost({ id: 'p3', ownerId: 'userA', handle: '@a', caption: 'x', createdAt: 3000 });
      await ops.addComment({ id: 'c2', videoId: 'p3', videoOwnerId: 'userA', userId: 'userB', handle: '@b', text: 'from b', createdAt: 3100 });
      await ops.addComment({ id: 'c3', videoId: 'p3', videoOwnerId: 'userA', userId: 'userA', handle: '@a', text: 'my own', createdAt: 3200 });
      const inbox = await ops.listInbox('userA');
      assert.deepEqual(inbox.map((c) => c.id), ['c2']);
    });

    test('user videos are scoped to the owner', async () => {
      const ops = await makeOps();
      await ops.createPost({ id: 'p4', ownerId: 'userD', handle: '@d', caption: 'mine', createdAt: 4000 });
      await ops.createPost({ id: 'p5', ownerId: 'userE', handle: '@e', caption: 'theirs', createdAt: 4100 });
      const mine = await ops.listUserVideos('userD', { userId: 'userD' });
      assert.deepEqual(mine.map((v) => v.id), ['p4']);
    });

    test('validation: https-only video links, caption length, comment length', async () => {
      const ops = await makeOps();
      await assert.rejects(ops.createPost({ id: 'bad1', ownerId: 'userA', handle: '@a', caption: 'x', src: 'http://evil.test/v.mp4' }), (e) => e.permanent);
      await assert.rejects(ops.createPost({ id: 'bad2', ownerId: 'userA', handle: '@a', caption: 'x'.repeat(151) }), (e) => e.permanent);
      await ops.createPost({ id: 'ok1', ownerId: 'userA', handle: '@a', caption: 'x', src: 'https://cdn.test/v.mp4' });
      await assert.rejects(
        ops.addComment({ id: 'c9', videoId: 'ok1', videoOwnerId: 'userA', userId: 'userB', handle: '@b', text: 'y'.repeat(301) }),
        (e) => e.permanent,
      );
    });

    test('reports are stored, and only valid kinds are accepted', async () => {
      const ops = await makeOps();
      const r = await ops.reportContent({ id: 'r1', kind: 'video', targetId: 'p1', targetOwnerId: 'userA', reporterId: 'userB', reason: 'Spam or scams', createdAt: 5000 });
      assert.deepEqual(r, { ok: true });
      await assert.rejects(
        ops.reportContent({ id: 'r2', kind: 'banana', targetId: 'p1', targetOwnerId: 'userA', reporterId: 'userB', reason: 'x' }),
        (e) => e.permanent,
      );
    });

    test('blocks can be set and cleared, but not on yourself', async () => {
      const ops = await makeOps();
      assert.deepEqual(await ops.setBlock({ blockerId: 'userB', blockedId: 'userA', active: true }), { ok: true });
      assert.deepEqual(await ops.setBlock({ blockerId: 'userB', blockedId: 'userA', active: false }), { ok: true });
      await assert.rejects(ops.setBlock({ blockerId: 'userB', blockedId: 'userB', active: true }), (e) => e.permanent);
    });

    test('ping succeeds', async () => {
      const ops = await makeOps();
      assert.deepEqual(await ops.ping(), { ok: true });
    });
  });
}

await suite('memory store', async () => createOps(createMemoryStore()));

// SQLite: real database, same portable schema the Turso adapter uses.
let DatabaseSync = null;
try {
  ({ DatabaseSync } = await import('node:sqlite'));
} catch {
  // Node older than 22.5: SQLite suite is skipped.
}
if (DatabaseSync) {
  await suite('SQLite (portable schema)', async () => {
    const db = new DatabaseSync(':memory:');
    db.exec(SCHEMA);
    const run = async (sql, params) => {
      const stmt = db.prepare(sql);
      if (/^\s*(select|with)\b/i.test(sql)) return stmt.all(...params);
      stmt.run(...params);
      return [];
    };
    return createOps(createSqlStore(run));
  });
}

// Postgres: real database, same portable schema. Skipped unless PG_URL is set.
let pg = null;
if (process.env.PG_URL) {
  try {
    pg = await import('pg');
  } catch {
    console.log('pg driver not installed (npm i -D pg); Postgres suite skipped');
  }
}
if (pg) {
  const client = new pg.default.Client({ connectionString: process.env.PG_URL });
  await client.connect();
  await client.query('DROP SCHEMA IF EXISTS zt_test CASCADE; CREATE SCHEMA zt_test; SET search_path TO zt_test;');
  await client.query(SCHEMA);
  const pgRun = async (sql, params) => {
    let n = 0;
    const text = sql.replace(/\?/g, () => `$${++n}`);
    const res = await client.query(text, params);
    return res.rows.map((row) => ({ ...row }));
  };
  await suite('Postgres (portable schema)', async () => {
    await client.query('TRUNCATE videos, reactions, comments, reports, blocks');
    return createOps(createSqlStore(pgRun));
  });
  test.after(() => client.end());
}
