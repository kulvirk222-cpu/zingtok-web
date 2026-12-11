import { config } from '../../config.js';
import { createOps, COLUMNS } from '../../../shared/store-ops.js';

// PocketBase over REST. One collection per table with the same name. PocketBase reserves the field
// name "id", so our id is stored in a field called "rid". Setup: create the collections with the
// fields in shared/store-ops.js and set the API rules (see README).
const base = () => config.pocketbase.url.replace(/\/$/, '');
const isConfigured = () => Boolean(config.pocketbase?.url);

const field = (name) => (name === 'id' ? 'rid' : name);
const quote = (value) => JSON.stringify(String(value));

function toRow(table, record) {
  const row = { id: record.rid };
  for (const col of COLUMNS[table]) if (col !== 'id' && record[col] !== undefined) row[col] = record[col];
  return row;
}

async function call(path, init = {}) {
  const res = await fetch(`${base()}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  if (!res.ok && res.status !== 404) throw Object.assign(new Error(`PocketBase ${res.status}`), { status: res.status });
  return res;
}

const store = {
  async find(table, where = {}, opts = {}) {
    const parts = [];
    for (const [name, cond] of Object.entries(where)) {
      if (cond && typeof cond === 'object' && 'in' in cond) {
        parts.push(`(${cond.in.map((v) => `${field(name)} = ${quote(v)}`).join(' || ')})`);
      } else {
        parts.push(`${field(name)} = ${quote(cond)}`);
      }
    }
    const params = new URLSearchParams();
    if (parts.length) params.set('filter', parts.join(' && '));
    if (opts.orderBy) params.set('sort', `${opts.desc ? '-' : ''}${field(opts.orderBy)}`);
    params.set('perPage', String(Math.min(opts.limit ?? 100, 500)));
    const res = await call(`/api/collections/${table}/records?${params}`);
    const { items } = await res.json();
    return items.map((rec) => toRow(table, rec));
  },

  async insertIgnore(table, row) {
    const existing = await store.find(table, { id: row.id }, { limit: 1 });
    if (existing.length) return;
    const { id, ...rest } = row;
    await call(`/api/collections/${table}/records`, {
      method: 'POST',
      body: JSON.stringify({ rid: id, ...rest }),
    });
  },

  async remove(table, id) {
    const res = await call(`/api/collections/${table}/records?${new URLSearchParams({ filter: `rid = ${quote(id)}` })}`);
    const { items } = await res.json();
    for (const rec of items) await call(`/api/collections/${table}/records/${rec.id}`, { method: 'DELETE' });
  },

  async ping() {
    await call('/api/health');
    return true;
  },
};

export const pocketbaseDb = { id: 'pocketbase', isConfigured, ...createOps(store) };
