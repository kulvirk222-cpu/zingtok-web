// ZingTok gateway: the Cloudflare Worker that holds every secret key.
// Routes:
//   POST /db/<engine>/<operation>   database operations (neon, turso, couchdb, neo4j)
//   POST /r2 /bunny /stream /b2 /imagekit /mux   upload signing and uploads
//   GET  /mux-status?id=...         Mux processing status
//   GET  /health                    liveness check
import { handleDb } from './db.js';
import { handleMedia } from './media.js';
import { json, corsHeaders, verifyUser } from './util.js';

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      const url = new URL(request.url);
      const path = url.pathname;

      if (request.method === 'GET' && path === '/health') return json({ ok: true }, 200, cors);

      const user = await verifyUser(request, env);

      const dbMatch = path.match(/^\/db\/([a-z0-9]+)\/([a-zA-Z]+)$/);
      if (dbMatch) {
        return await handleDb({ request, env, engine: dbMatch[1], op: dbMatch[2], user, cors });
      }

      return await handleMedia({ request, env, path, url, user, cors });
    } catch (err) {
      return json({ error: err.message }, err.status || 502, cors);
    }
  },
};
