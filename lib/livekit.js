// Shared server helpers for live recording: LiveKit Egress calls, webhook verification, Supabase checks.
// Runs only on the server (Vercel). Secrets are read from environment variables, never sent to the browser.
const crypto = require("crypto");

const SUPABASE_URL = "https://okwvnklmvxutpwoatwiu.supabase.co";
const SUPABASE_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9rd3Zua2xtdnh1dHB3b2F0d2l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4MTMzMDQsImV4cCI6MjExMjM4OTMwNH0.XyeQ9Yg8EfxdbRolC-ifIVN2U3sIMwid9Chg9x-h4GQ";

// Reads an environment variable and removes stray spaces or line breaks from copy-paste.
const clean = (name) => (process.env[name] || "").trim();

const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

// A short-lived server token that is allowed to control Egress (roomRecord).
function serverToken(apiKey, apiSecret, grant) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({ iss: apiKey, sub: "zingtok-server", nbf: now - 10, exp: now + 600, video: grant }));
  const sig = b64url(crypto.createHmac("sha256", apiSecret).update(header + "." + payload).digest());
  return `${header}.${payload}.${sig}`;
}

// Calls one LiveKit Egress method (Twirp over HTTPS, JSON body).
async function egressCall(method, body) {
  const host = clean("LIVEKIT_URL").replace(/^wss:/, "https:").replace(/^ws:/, "http:");
  const token = serverToken(clean("LIVEKIT_API_KEY"), clean("LIVEKIT_API_SECRET"), { roomRecord: true });
  const r = await fetch(`${host}/twirp/livekit.Egress/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`LiveKit ${method} failed (${r.status}): ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : {};
}

// Checks a LiveKit webhook. Returns { claims } when valid, or { error } saying which check failed (never a secret).
function checkWebhook(authHeader, rawBody) {
  const parts = String(authHeader || "").split(".");
  if (parts.length !== 3) return { error: "no token in the Authorization header" };
  const [h, p, sig] = parts;
  const expect = b64url(crypto.createHmac("sha256", clean("LIVEKIT_API_SECRET")).update(`${h}.${p}`).digest());
  if (expect !== sig) {
    let signedBy = "(unreadable)";
    try { signedBy = JSON.parse(Buffer.from(p.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")).iss || "(none)"; } catch { /* keep default */ }
    const expects = clean("LIVEKIT_API_KEY") || "(missing)";
    if (signedBy !== expects) return { error: `signed by key "${signedBy}" but this app expects key "${expects}": the LiveKit webhook belongs to another key or project` };
    return { error: "signed by the expected key, but the secret in Vercel does not match it" };
  }
  let claims;
  try { claims = JSON.parse(Buffer.from(p.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")); }
  catch { return { error: "token claims unreadable" }; }
  const hash = crypto.createHash("sha256").update(rawBody).digest();
  if (claims.sha256 !== hash.toString("base64") && claims.sha256 !== b64url(hash)) return { error: `body hash does not match (body is ${rawBody.length} bytes)` };
  return { claims };
}
function verifyWebhook(authHeader, rawBody) {
  const r = checkWebhook(authHeader, rawBody);
  return r.claims || null;
}

// The Supabase S3 endpoint for this project: https://<project host>/storage/v1/s3
// Accepts the host with or without the path, a trailing slash, or the .storage. form; always returns the standard form.
const PROJECT_HOST = "okwvnklmvxutpwoatwiu.supabase.co";
function s3Endpoint() {
  const raw = clean("S3_ENDPOINT");
  try {
    const host = new URL(raw).host;
    if (host === PROJECT_HOST || host === "okwvnklmvxutpwoatwiu.storage.supabase.co") return `https://${PROJECT_HOST}/storage/v1/s3`;
  } catch { /* not a URL: fall through */ }
  return raw;
}
// Settings summary for the owner. Lengths, names and the host only. Never the secret itself.
function s3Summary() {
  const raw = clean("S3_ENDPOINT");
  let host = "(missing)";
  try { host = new URL(raw).host || "(missing)"; } catch { host = raw ? "(not a web address)" : "(missing)"; }
  const keyId = clean("S3_ACCESS_KEY_ID");
  const secret = clean("S3_SECRET_ACCESS_KEY");
  return {
    region: clean("S3_REGION") || "(missing)",
    bucket: clean("S3_BUCKET") || "(missing)",
    endpointHost: host,
    endpointOk: s3Endpoint() === `https://${PROJECT_HOST}/storage/v1/s3`,
    accessKeyIdLength: keyId.length,
    secretLength: secret.length,
    secretSameAsKeyId: secret.length > 0 && secret === keyId,
  };
}

// Who is calling? Ask Supabase with the caller's own sign-in token.
async function getUserId(userToken) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${userToken}` } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? u.id : null;
}

// Which kind of key is in SUPABASE_SERVICE_ROLE_KEY? Only the public "role" is read; the key is never printed.
function serviceKeyRole() {
  const k = clean("SUPABASE_SERVICE_ROLE_KEY");
  if (!k) return "missing";
  if (k.startsWith("sb_secret_")) return "service_role";
  if (k.startsWith("sb_publishable_")) return "publishable";
  const parts = k.split(".");
  if (parts.length === 3) {
    try {
      const claims = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
      return claims.role || "unknown";
    } catch { return "unknown"; }
  }
  return "unknown";
}
function assertServiceKey() {
  const role = serviceKeyRole();
  if (role === "service_role") return;
  if (role === "missing") throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set in Vercel");
  throw new Error(`SUPABASE_SERVICE_ROLE_KEY in Vercel is the "${role}" key. It must be the service_role (secret) key from Supabase > Project Settings > API`);
}

// Server-side database access (service role). Only used after the caller is verified.
const svcHeaders = () => ({
  apikey: clean("SUPABASE_SERVICE_ROLE_KEY"),
  Authorization: `Bearer ${clean("SUPABASE_SERVICE_ROLE_KEY")}`,
  "Content-Type": "application/json",
  Prefer: "return=representation",
});
async function svcGet(path) {
  assertServiceKey();
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: svcHeaders() });
  if (!r.ok) throw new Error(`Database read failed (${r.status}): ${(await r.text()).slice(0, 160)}`);
  const rows = await r.json();
  return rows[0] || null;
}
async function svcPatch(path, body) {
  assertServiceKey();
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method: "PATCH", headers: svcHeaders(), body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Database update failed (${r.status}): ${(await r.text()).slice(0, 160)}`);
}
async function svcInsert(table, row) {
  assertServiceKey();
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, { method: "POST", headers: svcHeaders(), body: JSON.stringify(row) });
  if (!r.ok) throw new Error(`Database insert failed (${r.status}): ${(await r.text()).slice(0, 160)}`);
}
// The file path of a live recording: <owner id>/live-<session id>.mp4 (one file per live).
const recordingPath = (ownerId, sid) => `${ownerId}/live-${sid}.mp4`;
const publicVideoUrl = (path) => `${SUPABASE_URL}/storage/v1/object/public/videos/${path}`;

async function svcList(path) {
  assertServiceKey();
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: svcHeaders() });
  if (!r.ok) throw new Error(`Database read failed (${r.status}): ${(await r.text()).slice(0, 160)}`);
  return r.json();
}

// Asks LiveKit for the recordings of one live room (finished or not).
async function listEgressFor(roomName) {
  const res = await egressCall("ListEgress", { room_name: roomName, active: false });
  return res.items || [];
}

// Writes one video row for a live (the Profile > Live list). Shared by every path that saves a recording.
async function saveLiveVideo(live, sid, durationSeconds, sizeBytes) {
  const path = recordingPath(live.host_id, sid);
  const dup = await svcGet(`videos?live_session_id=eq.${encodeURIComponent(sid)}&select=id`);
  if (dup) return "duplicate";
  const profile = await svcGet(`profiles?id=eq.${encodeURIComponent(live.host_id)}&select=handle`);
  await svcInsert("videos", {
    id: crypto.randomUUID(),
    owner_id: live.host_id,
    handle: (profile && profile.handle) || "@user",
    title: live.title || "Live",
    caption: "",
    sound: "Live",
    tone: 0,
    media_type: "video",
    src: publicVideoUrl(path),
    thumbnail_url: null,
    hashtags: [],
    subscribers_only: false,
    is_private: false,
    live_session_id: sid,
    duration_seconds: Math.max(0, Math.round(durationSeconds || 0)),
    file_size: Math.max(0, Number(sizeBytes || 0)),
  });
  return "saved";
}

// Saves one FINISHED recording (LiveKit's own report) to the host's Profile Live tab.
// Deletes the file instead when the host chose Delete. Returns "saved", "deleted", "duplicate" or "unknown".
async function finishRecording(info) {
  const sid = info.roomName;
  const live = await svcGet(`live_sessions?id=eq.${encodeURIComponent(sid)}&select=id,host_id,title,keep_recording,started_at,ended_at,egress_id`);
  if (!live) return "unknown";
  const path = recordingPath(live.host_id, sid);
  if (!live.keep_recording) {
    await fetch(`${SUPABASE_URL}/storage/v1/object/videos/${path}`, { method: "DELETE", headers: svcHeaders() });
    return "deleted";
  }
  const file = (info.fileResults || info.file_results || [])[0] || {};
  const duration = Number(file.duration || 0) / 1e9 || ((live.ended_at - live.started_at) / 1000);
  return saveLiveVideo(live, sid, duration, Number(file.size || 0));
}

// Fallback when LiveKit does not list the recording: the file is checked in Storage at the path we write to,
// and the live must match the recording id we started. Nothing from an unverified request is trusted.
async function finishFromStorage(sid, egressId) {
  const live = await svcGet(`live_sessions?id=eq.${encodeURIComponent(sid)}&select=id,host_id,title,keep_recording,started_at,ended_at,egress_id`);
  if (!live || !live.ended_at || !live.egress_id) return "not-ready";
  if (egressId && live.egress_id !== egressId) return "mismatch";
  if (!live.keep_recording) return "not-kept";
  const path = recordingPath(live.host_id, sid);
  const head = await fetch(`${SUPABASE_URL}/storage/v1/object/videos/${path}`, { method: "HEAD", headers: svcHeaders() });
  if (!head.ok) return "file-missing";
  const size = Number(head.headers.get("content-length") || 0);
  if (size < 20000) return "file-too-small";
  return saveLiveVideo(live, sid, (live.ended_at - live.started_at) / 1000, size);
}

module.exports = {
  SUPABASE_URL, egressCall, verifyWebhook, checkWebhook, getUserId, svcGet, svcList, svcPatch, svcInsert, svcHeaders, serviceKeyRole, assertServiceKey,
  recordingPath, publicVideoUrl, listEgressFor, finishRecording, finishFromStorage, s3Endpoint, s3Summary,
};
