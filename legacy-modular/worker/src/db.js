// Database gateway. Each engine's credentials are Worker secrets, so they never reach the browser.
// Operations come from shared/store-ops.js, the same code the browser uses, so behaviour matches.
//
// Ownership is enforced here, on the server: a write must name the signed-in user as its owner
// (the same rule Row Level Security applies on Supabase). Reads are public except the inbox.
import { createOps, createSqlStore } from '../../shared/store-ops.js';
import { json, httpError, readJson } from './util.js';

const ENGINES = ['neon', 'turso', 'couchdb', 'neo4j'];
const READ_OPS = ['getFeed', 'listComments', 'listUserVideos', 'ping'];
const WRITE_OWNER = {
  setReaction: 'userId',
  addComment: 'userId',
  createPost: 'ownerId',
  reportContent: 'reporterId',
  setBlock: 'blockerId',
};
const SIGNED_IN_READ_OWNER = { listInbox: 'userId' };
const ALL_OPS = [...READ_OPS, ...Object.keys(WRITE_OWNER), ...Object.keys(SIGNED_IN_READ_OWNER)];

// An engine is enabled only when its secrets are present. Otherwise it answers 404.
const enabled = {
  neon: (env) => env.NEON_SQL_HOST && env.NEON_CONNECTION_STRING,
  turso: (env) => env.TURSO_URL && env.TURSO_TOKEN,
  couchdb: (env) => env.COUCH_URL && env.COUCH_DB,
  neo4j: (env) => env.NEO4J_HTTP_URL,
};

export async function handleDb({ request, env, engine, op, user, cors }) {
  if (!ENGINES.includes(engine) || !enabled[engine](env)) throw httpError(404, 'Engine not enabled');
  if (!ALL_OPS.includes(op)) throw httpError(404, 'Unknown operation');

  const args = op === 'ping' ? {} : await readJson(request);

  const writeField = WRITE_OWNER[op];
  const readField = SIGNED_IN_READ_OWNER[op];
  if (writeField || readField) {
    if (!user) throw httpError(401, 'Sign in required');
    if (args[writeField ?? readField] !== user.id) throw httpError(403, 'You can only act as yourself');
  }

  const ops = createOps(storeFor(engine, env));
  return json(await ops[op](args), 200, cors);
}

function storeFor(engine, env) {
  if (engine === 'neon') return createSqlStore(neonRun(env));
  if (engine === 'turso') return createSqlStore(tursoRun(env));
  if (engine === 'couchdb') return couchStore(env);
  return neo4jStore(env);
}

// ---------- Neon (Postgres over HTTPS) ----------
// Neon's serverless HTTP endpoint: POST https://<host>/sql with the connection string in a header.
const toPg = (sql) => {
  let n = 0;
  return sql.replace(/\?/g, () => `$${++n}`);
};

const numericFields = (row) => {
  const out = { ...row };
  for (const key of ['createdAt', 'tone']) if (out[key] !== undefined && out[key] !== null) out[key] = Number(out[key]);
  return out;
};

function neonRun(env) {
  return async (sql, params) => {
    const res = await fetch(`https://${env.NEON_SQL_HOST}/sql`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Neon-Connection-String': env.NEON_CONNECTION_STRING,
      },
      body: JSON.stringify({ query: toPg(sql), params }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw httpError(502, `Neon error: ${data.message ?? res.status}`);
    return (data.rows ?? []).map(numericFields);
  };
}

// ---------- Turso (SQLite over HTTP) ----------
// Turso pipeline API: POST {url}/v2/pipeline with typed arguments.
const toTursoArg = (v) => {
  if (v === null || v === undefined) return { type: 'null' };
  if (typeof v === 'number') return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
  if (typeof v === 'boolean') return { type: 'integer', value: v ? '1' : '0' };
  return { type: 'text', value: String(v) };
};

const fromTursoCell = (cell) => {
  if (!cell || cell.type === 'null') return null;
  if (cell.type === 'integer' || cell.type === 'float') return Number(cell.value);
  return cell.value;
};

function tursoRun(env) {
  return async (sql, params) => {
    const res = await fetch(`${env.TURSO_URL.replace(/\/$/, '')}/v2/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.TURSO_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          { type: 'execute', stmt: { sql, args: params.map(toTursoArg) } },
          { type: 'close' },
        ],
      }),
    });
    const data = await res.json().catch(() => ({}));
    const result = data.results?.[0];
    if (!res.ok || !result || result.type === 'error') {
      throw httpError(502, `Turso error: ${result?.error?.message ?? res.status}`);
    }
    const { cols, rows } = result.response.result;
    return rows.map((cells) => {
      const row = {};
      cols.forEach((c, i) => {
        row[c.name] = fromTursoCell(cells[i]);
      });
      return numericFields(row);
    });
  };
}

// ---------- CouchDB (document store over REST) ----------
// Each row is a document with _id "<table>:<id>" and a "type" field. Queries use Mango _find.
function couchStore(env) {
  const base = `${env.COUCH_URL.replace(/\/$/, '')}/${env.COUCH_DB}`;
  const headers = {
    Authorization: `Basic ${btoa(`${env.COUCH_USER}:${env.COUCH_PASSWORD}`)}`,
    'Content-Type': 'application/json',
  };
  const docPath = (table, id) => `${base}/${encodeURIComponent(`${table}:${id}`)}`;
  const strip = (doc) => {
    const { _id, _rev, type, ...row } = doc;
    return numericFields(row);
  };

  return {
    async find(table, where = {}, opts = {}) {
      const selector = { type: table };
      for (const [field, cond] of Object.entries(where)) {
        selector[field] = cond && typeof cond === 'object' && 'in' in cond ? { $in: cond.in } : cond;
      }
      const limit = opts.limit ?? 1000;
      const res = await fetch(`${base}/_find`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ selector, limit }),
      });
      if (!res.ok) throw httpError(502, `CouchDB find failed (${res.status})`);
      let rows = ((await res.json()).docs ?? []).map(strip);
      if (opts.orderBy) {
        const dir = opts.desc ? -1 : 1;
        rows.sort((a, b) => (a[opts.orderBy] > b[opts.orderBy] ? 1 : -1) * dir);
      }
      return rows.slice(0, limit);
    },

    async insertIgnore(table, row) {
      const res = await fetch(docPath(table, row.id), {
        method: 'PUT',
        headers,
        body: JSON.stringify({ ...row, _id: `${table}:${row.id}`, type: table }),
      });
      if (!res.ok && res.status !== 409) throw httpError(502, `CouchDB write failed (${res.status})`);
    },

    async remove(table, id) {
      const got = await fetch(docPath(table, id), { headers });
      if (got.status === 404) return;
      if (!got.ok) throw httpError(502, `CouchDB read failed (${got.status})`);
      const doc = await got.json();
      const del = await fetch(`${docPath(table, id)}?rev=${encodeURIComponent(doc._rev)}`, {
        method: 'DELETE',
        headers,
      });
      if (!del.ok && del.status !== 404) throw httpError(502, `CouchDB delete failed (${del.status})`);
    },

    async ping() {
      const res = await fetch(base, { headers });
      if (!res.ok) throw httpError(502, `CouchDB ping failed (${res.status})`);
      return true;
    },
  };
}

// ---------- Neo4j (graph database over the HTTP transaction API) ----------
// Each row is a node labelled with its table name. Properties are the row's fields.
function neo4jStore(env) {
  const auth = `Basic ${btoa(`${env.NEO4J_USER}:${env.NEO4J_PASSWORD}`)}`;

  async function cypher(statement, parameters = {}) {
    const res = await fetch(env.NEO4J_HTTP_URL, {
      method: 'POST',
      headers: { Authorization: auth, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ statements: [{ statement, parameters }] }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.errors?.length) {
      throw httpError(502, `Neo4j error: ${data.errors?.[0]?.message ?? res.status}`);
    }
    return (data.results?.[0]?.data ?? []).map((d) => d.row[0]);
  }

  const safeField = (name) => {
    if (!/^[a-zA-Z]+$/.test(name)) throw httpError(400, 'bad field name');
    return name;
  };

  return {
    async find(table, where = {}, opts = {}) {
      const parameters = { limit: opts.limit ?? 1000 };
      const clauses = [];
      Object.entries(where).forEach(([field, cond], i) => {
        const key = `p${i}`;
        if (cond && typeof cond === 'object' && 'in' in cond) {
          clauses.push(`n.${safeField(field)} IN $${key}`);
          parameters[key] = cond.in;
        } else {
          clauses.push(`n.${safeField(field)} = $${key}`);
          parameters[key] = cond;
        }
      });
      const where_ = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const order = opts.orderBy
        ? `ORDER BY n.${safeField(opts.orderBy)} ${opts.desc ? 'DESC' : 'ASC'}`
        : '';
      const rows = await cypher(
        `MATCH (n:${table}) ${where_} WITH n ${order} LIMIT $limit RETURN properties(n) AS p`,
        parameters,
      );
      return rows.map(numericFields);
    },

    async insertIgnore(table, row) {
      await cypher(`MERGE (n:${table} {id: $id}) ON CREATE SET n += $props`, { id: row.id, props: row });
    },

    async remove(table, id) {
      await cypher(`MATCH (n:${table} {id: $id}) DETACH DELETE n`, { id });
    },

    async ping() {
      await cypher('RETURN 1 AS ok');
      return true;
    },
  };
}
