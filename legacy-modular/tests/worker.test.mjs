// Tests the Worker's database gateway and routing with fake HTTP where a real service is not available.
// Run:  node --test tests/
// Turso is tested against real SQLite (Node 22.5+). Neon is tested against real Postgres when PG_URL is set.
// CouchDB uses a small fake server. Neo4j is only tested for request shape, because its Cypher needs a real database.
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../worker/src/index.js';
import { handleDb } from '../worker/src/db.js';

const SCHEMA = readFileSync(new URL('../backend/sql/portable-schema.sql', import.meta.url), 'utf8');
const ORIGINAL_FETCH = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

const fakeRequest = (body) => ({ json: async () => body, headers: new Headers() });
const user = (id) => ({ id });
const CORS = {};

async function dbCall(env, engine, op, args, signedInAs) {
  const res = await handleDb({
    request: fakeRequest(args),
    env,
    engine,
    op,
    user: signedInAs ? user(signedInAs) : null,
    cors: CORS,
  });
  return { status: res.status, body: await res.json() };
}

// ---------- Ownership rules (engine-independent; use the Turso path) ----------
describe('ownership rules on the Worker', () => {
  const env = { TURSO_URL: 'https://turso.test', TURSO_TOKEN: 't' };
  beforeEach(() => {
    globalThis.fetch = async () => new Response(JSON.stringify({ results: [{ type: 'ok', response: { type: 'execute', result: { cols: [], rows: [] } } }] }));
  });

  test('a write without sign-in is refused (401)', async () => {
    await assert.rejects(dbCall(env, 'turso', 'setReaction', { videoId: 'v1', userId: 'userA', kind: 'like', active: true }), (e) => e.status === 401);
  });

  test('a user cannot write as someone else (403)', async () => {
    await assert.rejects(
      dbCall(env, 'turso', 'setReaction', { videoId: 'v1', userId: 'userB', kind: 'like', active: true }, 'userA'),
      (e) => e.status === 403,
    );
  });

  test('a user cannot read another user\'s inbox (403)', async () => {
    await assert.rejects(dbCall(env, 'turso', 'listInbox', { userId: 'userB' }, 'userA'), (e) => e.status === 403);
  });

  test('an engine without credentials answers 404 and is not reachable', async () => {
    await assert.rejects(dbCall({}, 'turso', 'getFeed', {}), (e) => e.status === 404);
  });

  test('an unknown operation answers 404', async () => {
    await assert.rejects(dbCall(env, 'turso', 'dropEverything', {}), (e) => e.status === 404);
  });
});

// ---------- Turso: real SQLite behind the Turso pipeline protocol ----------
const sqliteTest = (() => {
  try {
    return require_sqlite();
  } catch {
    return null;
  }
})();
function require_sqlite() {
  // Loaded lazily so the file still runs on older Node versions.
  return globalThis.process?.getBuiltinModule?.('node:sqlite') ?? null;
}

if (sqliteTest) {
  describe('Turso gateway over real SQLite', () => {
    let db;
    const env = { TURSO_URL: 'https://turso.test', TURSO_TOKEN: 'secret' };

    const fromArg = (a) => {
      if (a.type === 'null') return null;
      if (a.type === 'integer') return Number(a.value);
      if (a.type === 'float') return a.value;
      return a.value;
    };
    const toCell = (v) => {
      if (v === null || v === undefined) return { type: 'null' };
      if (typeof v === 'number') return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
      return { type: 'text', value: String(v) };
    };

    beforeEach(() => {
      db = new sqliteTest.DatabaseSync(':memory:');
      db.exec(SCHEMA);
      globalThis.fetch = async (url, init) => {
        assert.equal(url, 'https://turso.test/v2/pipeline');
        assert.equal(init.headers.Authorization, 'Bearer secret', 'Turso token is sent');
        const { requests } = JSON.parse(init.body);
        const { sql, args } = requests[0].stmt;
        const params = args.map(fromArg);
        const stmt = db.prepare(sql);
        if (/^\s*select/i.test(sql)) {
          const rows = stmt.all(...params);
          const cols = rows.length ? Object.keys(rows[0]).map((name) => ({ name })) : [];
          const body = {
            results: [{ type: 'ok', response: { type: 'execute', result: { cols, rows: rows.map((r) => Object.values(r).map(toCell)) } } }],
          };
          return new Response(JSON.stringify(body));
        }
        stmt.run(...params);
        return new Response(JSON.stringify({ results: [{ type: 'ok', response: { type: 'execute', result: { cols: [], rows: [] } } }] }));
      };
    });

    test('post, like, comment, and read back through the gateway', async () => {
      await dbCall(env, 'turso', 'createPost', { id: 't1', ownerId: 'userA', handle: '@a', caption: 'turso post', tone: 2, src: null, createdAt: 10 }, 'userA');
      await dbCall(env, 'turso', 'setReaction', { videoId: 't1', userId: 'userB', kind: 'like', active: true }, 'userB');
      await dbCall(env, 'turso', 'addComment', { id: 'tc1', videoId: 't1', videoOwnerId: 'userA', userId: 'userB', handle: '@b', text: 'hi', createdAt: 11 }, 'userB');
      const feed = (await dbCall(env, 'turso', 'getFeed', { userId: 'userB' })).body;
      const v = feed.videos.find((x) => x.id === 't1');
      assert.equal(v.likeCount, 1);
      assert.equal(v.likedByMe, true);
      assert.equal(v.commentCount, 1);
      assert.equal(typeof v.createdAt, 'number');
    });

    test('a user cannot delete someone else\'s like through the gateway', async () => {
      await dbCall(env, 'turso', 'createPost', { id: 't1', ownerId: 'userA', handle: '@a', caption: 'x', createdAt: 5 }, 'userA');
      await dbCall(env, 'turso', 'setReaction', { videoId: 't1', userId: 'userB', kind: 'like', active: true }, 'userB');
      await assert.rejects(
        dbCall(env, 'turso', 'setReaction', { videoId: 't1', userId: 'userB', kind: 'like', active: false }, 'userC'),
        (e) => e.status === 403,
      );
      const v = (await dbCall(env, 'turso', 'getFeed', { userId: 'userB' })).body.videos.find((x) => x.id === 't1');
      assert.equal(v.likeCount, 1, 'like is still there');
    });

    test('report and block are stored', async () => {
      await dbCall(env, 'turso', 'reportContent', { id: 'tr1', kind: 'comment', targetId: 'tc1', targetOwnerId: 'userB', reporterId: 'userA', reason: 'Spam or scams', createdAt: 12 }, 'userA');
      await dbCall(env, 'turso', 'setBlock', { blockerId: 'userA', blockedId: 'userB', active: true }, 'userA');
      assert.equal(db.prepare('select count(*) as n from reports').get().n, 1);
      assert.equal(db.prepare('select count(*) as n from blocks').get().n, 1);
    });
  });
}

// ---------- Neon: real Postgres behind the Neon SQL-over-HTTP protocol ----------
if (process.env.PG_URL) {
  describe('Neon gateway over real Postgres', () => {
    let client;
    const env = { NEON_SQL_HOST: 'neon.test', NEON_CONNECTION_STRING: 'postgres://ignored' };

    beforeEach(async () => {
      const pg = await import('pg');
      client = new pg.default.Client({ connectionString: process.env.PG_URL });
      await client.connect();
      await client.query('DROP SCHEMA IF EXISTS zt_neon CASCADE; CREATE SCHEMA zt_neon; SET search_path TO zt_neon;');
      await client.query(SCHEMA);
      globalThis.fetch = async (url, init) => {
        assert.equal(url, 'https://neon.test/sql');
        assert.equal(init.headers['Neon-Connection-String'], 'postgres://ignored');
        const { query, params } = JSON.parse(init.body);
        const res = await client.query(query, params);
        return new Response(JSON.stringify({ rows: res.rows }));
      };
    });
    afterEach(async () => client?.end());

    test('post, like, read back, and numbers come back as numbers', async () => {
      await dbCall(env, 'neon', 'createPost', { id: 'n1', ownerId: 'userA', handle: '@a', caption: 'neon post', tone: 3, createdAt: 50 }, 'userA');
      await dbCall(env, 'neon', 'setReaction', { videoId: 'n1', userId: 'userB', kind: 'like', active: true }, 'userB');
      const v = (await dbCall(env, 'neon', 'getFeed', { userId: 'userB' })).body.videos.find((x) => x.id === 'n1');
      assert.equal(v.likeCount, 1);
      assert.equal(typeof v.createdAt, 'number');
      assert.equal(typeof v.tone, 'number');
    });
  });
} else {
  test('Neon gateway test skipped (set PG_URL to run it)', { skip: true }, () => {});
}

// ---------- CouchDB: fake server implementing the REST and _find calls the adapter uses ----------
describe('CouchDB gateway (fake server)', () => {
  const docs = new Map();
  const env = { COUCH_URL: 'https://couch.test', COUCH_DB: 'zingtok', COUCH_USER: 'u', COUCH_PASSWORD: 'p' };

  beforeEach(() => {
    docs.clear();
    globalThis.fetch = async (url, init = {}) => {
      const u = new URL(url);
      const method = init.method || 'GET';
      if (u.pathname.endsWith('/_find')) {
        const { selector, limit } = JSON.parse(init.body);
        const hits = [...docs.values()].filter((d) =>
          Object.entries(selector).every(([k, c]) =>
            c && typeof c === 'object' && '$in' in c ? c.$in.includes(d[k]) : d[k] === c,
          ),
        );
        return new Response(JSON.stringify({ docs: hits.slice(0, limit) }));
      }
      if (u.pathname === '/zingtok' && method === 'GET') return new Response('{"db_name":"zingtok"}');
      const id = decodeURIComponent(u.pathname.split('/').pop());
      if (method === 'PUT') {
        if (docs.has(id)) return new Response('{"error":"conflict"}', { status: 409 });
        const body = JSON.parse(init.body);
        docs.set(id, { ...body, _id: id, _rev: '1-a' });
        return new Response('{"ok":true}', { status: 201 });
      }
      if (method === 'DELETE') {
        const doc = docs.get(id);
        if (!doc) return new Response('{}', { status: 404 });
        if (u.searchParams.get('rev') !== doc._rev) return new Response('{}', { status: 409 });
        docs.delete(id);
        return new Response('{"ok":true}');
      }
      const doc = docs.get(id);
      if (!doc) return new Response('{"error":"not_found"}', { status: 404 });
      return new Response(JSON.stringify(doc));
    };
  });

  test('post, like, comment, and read back', async () => {
    await dbCall(env, 'couchdb', 'createPost', { id: 'cdb1', ownerId: 'userA', handle: '@a', caption: 'couch post', tone: 0, createdAt: 100 }, 'userA');
    await dbCall(env, 'couchdb', 'setReaction', { videoId: 'cdb1', userId: 'userB', kind: 'like', active: true }, 'userB');
    await dbCall(env, 'couchdb', 'addComment', { id: 'cc1', videoId: 'cdb1', videoOwnerId: 'userA', userId: 'userB', handle: '@b', text: 'great', createdAt: 101 }, 'userB');
    const v = (await dbCall(env, 'couchdb', 'getFeed', { userId: 'userB' })).body.videos.find((x) => x.id === 'cdb1');
    assert.equal(v.likeCount, 1);
    assert.equal(v.commentCount, 1);
    assert.equal(v.likedByMe, true);
  });

  test('unliking removes the reaction document', async () => {
    await dbCall(env, 'couchdb', 'createPost', { id: 'cdb2', ownerId: 'userA', handle: '@a', caption: 'x', createdAt: 200 }, 'userA');
    await dbCall(env, 'couchdb', 'setReaction', { videoId: 'cdb2', userId: 'userB', kind: 'like', active: true }, 'userB');
    await dbCall(env, 'couchdb', 'setReaction', { videoId: 'cdb2', userId: 'userB', kind: 'like', active: false }, 'userB');
    const v = (await dbCall(env, 'couchdb', 'getFeed', { userId: 'userB' })).body.videos.find((x) => x.id === 'cdb2');
    assert.equal(v.likeCount, 0);
  });

  test('a duplicate post does not overwrite the first copy', async () => {
    await dbCall(env, 'couchdb', 'createPost', { id: 'cdb3', ownerId: 'userA', handle: '@a', caption: 'first', createdAt: 300 }, 'userA');
    await dbCall(env, 'couchdb', 'createPost', { id: 'cdb3', ownerId: 'userA', handle: '@a', caption: 'second', createdAt: 301 }, 'userA');
    assert.equal(docs.get('videos:cdb3').caption, 'first');
  });
});

// ---------- Neo4j: request shape only (Cypher needs a real database) ----------
describe('Neo4j gateway request shape', () => {
  test('sends a parameterised Cypher statement with basic auth', async () => {
    let sent = null;
    globalThis.fetch = async (url, init) => {
      sent = { url, init, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ results: [{ columns: ['p'], data: [] }], errors: [] }));
    };
    const env = { NEO4J_HTTP_URL: 'https://neo.test/db/neo4j/tx/commit', NEO4J_USER: 'neo', NEO4J_PASSWORD: 'pw' };
    const out = await dbCall(env, 'neo4j', 'getFeed', {}, null);
    assert.deepEqual(out.body, { videos: [] });
    assert.equal(sent.url, 'https://neo.test/db/neo4j/tx/commit');
    assert.match(sent.init.headers.Authorization, /^Basic /);
    assert.match(sent.body.statements[0].statement, /MATCH \(n:videos\)/);
  });
});

// ---------- Routing ----------
describe('worker routing', () => {
  test('GET /health answers ok without any credentials', async () => {
    const res = await worker.fetch(new Request('https://gw.test/health'), {});
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
  });

  test('an unknown route answers 404 with JSON', async () => {
    const res = await worker.fetch(new Request('https://gw.test/nope', { method: 'POST' }), {});
    assert.equal(res.status, 404);
  });

  test('upload routes refuse requests without a signed-in user', async () => {
    const res = await worker.fetch(new Request('https://gw.test/r2?name=a.mp4', { method: 'POST' }), { SUPABASE_URL: 'https://x.test' });
    assert.equal(res.status, 401);
  });
});
