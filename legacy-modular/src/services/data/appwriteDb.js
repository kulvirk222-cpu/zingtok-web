import { config } from '../../config.js';
import { createOps, COLUMNS } from '../../../shared/store-ops.js';

// Appwrite Database over REST. Collection ids come from config.appwrite.collections.
// One-time setup: backend/appwrite/SETUP.md.
const PAGE = 100; // Appwrite returns at most 100 documents per request

const cfg = () => config.appwrite;
const endpoint = () => cfg().endpoint.replace(/\/$/, '');

const isConfigured = () =>
  Boolean(cfg().endpoint && cfg().projectId && cfg().databaseId && cfg().collections) &&
  Object.keys(COLUMNS).every((t) => cfg().collections[t]);

function request(path, init = {}) {
  return fetch(`${endpoint()}${path}`, {
    ...init,
    headers: {
      'X-Appwrite-Project': cfg().projectId,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
}

const documentsPath = (table) =>
  `/databases/${cfg().databaseId}/collections/${cfg().collections[table]}/documents`;

const strip = (doc) => {
  const row = {};
  for (const [key, value] of Object.entries(doc)) if (!key.startsWith('$')) row[key] = value;
  return row;
};

const store = {
  async find(table, where = {}, opts = {}) {
    const base = [];
    for (const [field, cond] of Object.entries(where)) {
      const values = cond && typeof cond === 'object' && 'in' in cond ? cond.in : [cond];
      base.push({ method: 'equal', attribute: field, values });
    }
    if (opts.orderBy) base.push({ method: opts.desc ? 'orderDesc' : 'orderAsc', attribute: opts.orderBy });
    const want = opts.limit ?? 100;

    const rows = [];
    let cursor = null;
    for (;;) {
      const queries = [...base, { method: 'limit', values: [Math.min(PAGE, want - rows.length)] }];
      if (cursor) queries.push({ method: 'cursorAfter', values: [cursor] });
      const qs = queries.map((q) => `queries[]=${encodeURIComponent(JSON.stringify(q))}`).join('&');
      const res = await request(`${documentsPath(table)}?${qs}`);
      if (!res.ok) throw Object.assign(new Error(`Appwrite ${res.status}`), { status: res.status });
      const { documents } = await res.json();
      rows.push(...documents.map(strip));
      if (documents.length < PAGE || rows.length >= want) break;
      cursor = documents[documents.length - 1].$id;
    }
    return rows.slice(0, want);
  },

  async insertIgnore(table, row) {
    const res = await request(documentsPath(table), {
      method: 'POST',
      body: JSON.stringify({ documentId: row.id, data: row }),
    });
    if (!res.ok && res.status !== 409) throw Object.assign(new Error(`Appwrite ${res.status}`), { status: res.status });
  },

  async remove(table, id) {
    const res = await request(`${documentsPath(table)}/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw Object.assign(new Error(`Appwrite ${res.status}`), { status: res.status });
  },

  async ping() {
    const res = await fetch(`${endpoint()}/health`, { headers: { 'X-Appwrite-Project': cfg().projectId } });
    if (!res.ok) throw new Error(`Appwrite health ${res.status}`);
    return true;
  },
};

export const appwriteDb = { id: 'appwrite', isConfigured, ...createOps(store) };
