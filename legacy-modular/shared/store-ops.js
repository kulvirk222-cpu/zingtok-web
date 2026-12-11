// Shared data operations for every database engine.
// Used in the browser (on-device, Appwrite, PocketBase) and in the Cloudflare Worker (Neon, Turso,
// CouchDB, Neo4j). A "store" implements four primitives, and every operation below is built from them,
// so each engine behaves the same way.
//
//   find(table, where, { orderBy, desc, limit })  -> rows (plain objects)
//   insertIgnore(table, row)                       inserts unless a row with the same id exists
//   remove(table, id)                              deletes by id; no-op if missing
//   ping()                                         throws if the store is unreachable
//
// where: { field: value } or { field: { in: [values] } }. An empty "in" list matches nothing.

export const COLUMNS = {
  videos: ['id', 'ownerId', 'handle', 'caption', 'sound', 'tone', 'src', 'createdAt'],
  reactions: ['id', 'videoId', 'userId', 'kind', 'createdAt'],
  comments: ['id', 'videoId', 'videoOwnerId', 'userId', 'handle', 'text', 'createdAt'],
  reports: ['id', 'kind', 'targetId', 'targetOwnerId', 'reporterId', 'reason', 'createdAt'],
  blocks: ['id', 'blockerId', 'blockedId', 'createdAt'],
};

const invalid = (message) => Object.assign(new Error(message), { status: 400, permanent: true });

const ID_PATTERN = /^[A-Za-z0-9_.@:-]{1,120}$/;
function requireId(value, name) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) throw invalid(`${name} is not a valid id`);
  return value;
}

function text(value, max, name, { required = true } = {}) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (required && !s) throw invalid(`${name} is required`);
  if (s.length > max) throw invalid(`${name} must be ${max} characters or fewer`);
  return s;
}

// Builds the operations for one store. Every method returns plain JSON-safe data.
export function createOps(store) {
  const find = (table, where = {}, opts = {}) => {
    if (!COLUMNS[table]) throw invalid(`unknown table ${table}`);
    for (const cond of Object.values(where)) {
      if (cond && typeof cond === 'object' && 'in' in cond && cond.in.length === 0) return Promise.resolve([]);
    }
    return store.find(table, where, opts);
  };

  // Likes, saves and comments for a set of videos, in two queries.
  async function signals(videoIds) {
    if (!videoIds.length) return { reactions: [], comments: [] };
    const [reactions, comments] = await Promise.all([
      find('reactions', { videoId: { in: videoIds } }, { limit: 5000 }),
      find('comments', { videoId: { in: videoIds } }, { limit: 5000 }),
    ]);
    return { reactions, comments };
  }

  function decorate(videos, { reactions, comments }, userId) {
    return videos.map((v) => {
      const mine = reactions.filter((r) => r.videoId === v.id);
      return {
        id: v.id,
        ownerId: v.ownerId,
        handle: v.handle,
        caption: v.caption,
        sound: v.sound,
        tone: v.tone,
        src: v.src ?? null,
        createdAt: v.createdAt,
        likeCount: mine.filter((r) => r.kind === 'like').length,
        saveCount: mine.filter((r) => r.kind === 'save').length,
        commentCount: comments.filter((c) => c.videoId === v.id).length,
        likedByMe: mine.some((r) => r.kind === 'like' && r.userId === userId),
        savedByMe: mine.some((r) => r.kind === 'save' && r.userId === userId),
      };
    });
  }

  return {
    async getFeed({ userId } = {}) {
      const videos = await find('videos', {}, { orderBy: 'createdAt', desc: true, limit: 30 });
      const sig = await signals(videos.map((v) => v.id));
      return { videos: decorate(videos, sig, userId) };
    },

    async listUserVideos(ownerId, { userId } = {}) {
      requireId(ownerId, 'ownerId');
      const videos = await find('videos', { ownerId }, { orderBy: 'createdAt', desc: true, limit: 60 });
      const sig = await signals(videos.map((v) => v.id));
      return decorate(videos, sig, userId);
    },

    async listComments(videoId) {
      requireId(videoId, 'videoId');
      return find('comments', { videoId }, { orderBy: 'createdAt', limit: 200 });
    },

    // Comments left on the signed-in user's videos, by other people, newest first.
    async listInbox(userId) {
      requireId(userId, 'userId');
      const rows = await find('comments', { videoOwnerId: userId }, { orderBy: 'createdAt', desc: true, limit: 40 });
      return rows.filter((c) => c.userId !== userId).slice(0, 30);
    },

    async setReaction({ videoId, userId, kind, active }) {
      requireId(videoId, 'videoId');
      requireId(userId, 'userId');
      if (kind !== 'like' && kind !== 'save') throw invalid('kind must be like or save');
      const id = `${videoId}|${userId}|${kind}`;
      if (active) await store.insertIgnore('reactions', { id, videoId, userId, kind, createdAt: Date.now() });
      else await store.remove('reactions', id);
      return { ok: true };
    },

    async addComment(c) {
      const row = {
        id: requireId(c.id, 'id'),
        videoId: requireId(c.videoId, 'videoId'),
        videoOwnerId: requireId(c.videoOwnerId, 'videoOwnerId'),
        userId: requireId(c.userId, 'userId'),
        handle: text(c.handle, 25, 'handle'),
        text: text(c.text, 300, 'comment'),
        createdAt: Number(c.createdAt) || Date.now(),
      };
      await store.insertIgnore('comments', row);
      return c;
    },

    async createPost(v) {
      if (v.src != null && !/^https:\/\/\S+$/.test(v.src)) throw invalid('video link must be https');
      const tone = Number.isInteger(v.tone) && v.tone >= 0 && v.tone <= 3 ? v.tone : 0;
      await store.insertIgnore('videos', {
        id: requireId(v.id, 'id'),
        ownerId: requireId(v.ownerId, 'ownerId'),
        handle: text(v.handle, 25, 'handle'),
        caption: text(v.caption, 150, 'caption'),
        sound: text(v.sound || 'Original sound', 60, 'sound'),
        tone,
        src: v.src ?? null,
        createdAt: Number(v.createdAt) || Date.now(),
      });
      return v;
    },

    // Reports are stored for review. Users cannot read them back through these operations.
    async reportContent(r) {
      const kind = r.kind;
      if (!['video', 'comment', 'user'].includes(kind)) throw invalid('kind must be video, comment or user');
      await store.insertIgnore('reports', {
        id: requireId(r.id, 'id'),
        kind,
        targetId: requireId(r.targetId, 'targetId'),
        targetOwnerId: requireId(r.targetOwnerId, 'targetOwnerId'),
        reporterId: requireId(r.reporterId, 'reporterId'),
        reason: text(r.reason, 80, 'reason'),
        createdAt: Number(r.createdAt) || Date.now(),
      });
      return { ok: true };
    },

    async setBlock({ blockerId, blockedId, active }) {
      requireId(blockerId, 'blockerId');
      requireId(blockedId, 'blockedId');
      if (blockerId === blockedId) throw invalid('you cannot block yourself');
      const id = `${blockerId}|${blockedId}`;
      if (active) await store.insertIgnore('blocks', { id, blockerId, blockedId, createdAt: Date.now() });
      else await store.remove('blocks', id);
      return { ok: true };
    },

    async ping() {
      await store.ping();
      return { ok: true };
    },
  };
}

// In-memory store. Used on the device as the local store, and by the tests.
export function createMemoryStore(initial = {}) {
  const tables = {};
  for (const name of Object.keys(COLUMNS)) tables[name] = [...(initial[name] ?? [])];

  const matches = (value, cond) =>
    cond && typeof cond === 'object' && 'in' in cond ? cond.in.includes(value) : value === cond;

  return {
    async find(table, where = {}, opts = {}) {
      let rows = tables[table].filter((row) =>
        Object.entries(where).every(([field, cond]) => matches(row[field], cond)),
      );
      if (opts.orderBy) {
        const dir = opts.desc ? -1 : 1;
        rows = [...rows].sort((a, b) => (a[opts.orderBy] > b[opts.orderBy] ? 1 : -1) * dir);
      }
      if (opts.limit) rows = rows.slice(0, opts.limit);
      return rows.map((r) => ({ ...r }));
    },
    async insertIgnore(table, row) {
      if (!tables[table].some((r) => r.id === row.id)) tables[table].push({ ...row });
    },
    async remove(table, id) {
      tables[table] = tables[table].filter((r) => r.id !== id);
    },
    async ping() {
      return true;
    },
    snapshot: () => tables,
  };
}

// SQL store (Postgres, SQLite, or any engine). `run(sql, params)` must resolve to an array of row
// objects. Placeholders are "?". Adapters convert them if their engine needs something else.
export function createSqlStore(run) {
  const ident = (name) => {
    if (!COLUMNS[name] && !/^[a-zA-Z_]+$/.test(name)) throw invalid(`bad identifier ${name}`);
    return `"${name}"`;
  };
  const numeric = (row) => ({
    ...row,
    ...(row.createdAt !== undefined ? { createdAt: Number(row.createdAt) } : {}),
    ...(row.tone !== undefined ? { tone: Number(row.tone) } : {}),
  });

  return {
    async find(table, where = {}, opts = {}) {
      const cols = COLUMNS[table];
      if (!cols) throw invalid(`unknown table ${table}`);
      const parts = [];
      const params = [];
      for (const [field, cond] of Object.entries(where)) {
        if (!cols.includes(field)) throw invalid(`unknown column ${field}`);
        if (cond && typeof cond === 'object' && 'in' in cond) {
          parts.push(`${ident(field)} IN (${cond.in.map(() => '?').join(', ')})`);
          params.push(...cond.in);
        } else {
          parts.push(`${ident(field)} = ?`);
          params.push(cond);
        }
      }
      let sql = `SELECT ${cols.map(ident).join(', ')} FROM ${ident(table)}`;
      if (parts.length) sql += ` WHERE ${parts.join(' AND ')}`;
      if (opts.orderBy) {
        if (!cols.includes(opts.orderBy)) throw invalid(`unknown column ${opts.orderBy}`);
        sql += ` ORDER BY ${ident(opts.orderBy)} ${opts.desc ? 'DESC' : 'ASC'}`;
      }
      sql += ' LIMIT ?';
      params.push(opts.limit ?? 1000);
      const rows = await run(sql, params);
      return rows.map(numeric);
    },

    async insertIgnore(table, row) {
      const cols = COLUMNS[table].filter((c) => row[c] !== undefined);
      await run(
        `INSERT INTO ${ident(table)} (${cols.map(ident).join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT (id) DO NOTHING`,
        cols.map((c) => row[c]),
      );
    },

    async remove(table, id) {
      await run(`DELETE FROM ${ident(table)} WHERE "id" = ?`, [id]);
    },

    async ping() {
      await run('SELECT 1 AS ok', []);
      return true;
    },
  };
}
