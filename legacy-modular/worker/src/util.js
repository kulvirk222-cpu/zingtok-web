export const MAX_BYTES = 60 * 1024 * 1024;
export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json' },
  });
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// Only origins listed in ALLOWED_ORIGINS may call the gateway from a browser.
export function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] || 'null',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    Vary: 'Origin',
  };
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw httpError(400, 'Request body must be JSON');
  }
}

// Confirms the bearer token with Supabase. Returns the user, or null when signed out or invalid.
export async function verifyUser(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || !env.SUPABASE_URL) return null;
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: auth, apikey: env.SUPABASE_ANON_KEY },
  });
  if (!res.ok) return null;
  return res.json();
}

export function checkUpload(size, contentType) {
  if (!size) throw httpError(411, 'Content-Length header required');
  if (size > MAX_BYTES) throw httpError(413, 'File is too large');
  if (!VIDEO_TYPES.includes(contentType)) throw httpError(415, 'Unsupported video type');
}

export const safeName = (name) => (name || '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'video.mp4';
