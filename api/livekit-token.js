// Issues a LiveKit access token for one user in one live session.
// Runs on Vercel as a serverless function. The API secret is read from the environment only.
const crypto = require("crypto");

const SUPABASE_URL = "https://okwvnklmvxutpwoatwiu.supabase.co";
const SUPABASE_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9rd3Zua2xtdnh1dHB3b2F0d2l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4MTMzMDQsImV4cCI6MjExMjM4OTMwNH0.XyeQ9Yg8EfxdbRolC-ifIVN2U3sIMwid9Chg9x-h4GQ";

const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

function signLiveKitToken({ apiKey, apiSecret, identity, name, room, canPublish }) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({
    iss: apiKey,
    sub: identity,
    name,
    nbf: now - 10,
    exp: now + 4 * 3600,
    video: { room, roomJoin: true, canSubscribe: true, canPublish, canPublishData: true },
  }));
  const sig = b64url(crypto.createHmac("sha256", apiSecret).update(header + "." + payload).digest());
  return `${header}.${payload}.${sig}`;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });

  // Trim spaces or line breaks that can come from copy-paste in Vercel; they break the token signature.
  const apiKey = (process.env.LIVEKIT_API_KEY || "").trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET || "").trim();
  const url = (process.env.LIVEKIT_URL || "").trim();
  const missing = [!apiKey && "LIVEKIT_API_KEY", !apiSecret && "LIVEKIT_API_SECRET", !url && "LIVEKIT_URL"].filter(Boolean);
  if (missing.length) return res.status(500).json({ error: "Live is not configured: " + missing.join(", ") + " missing in Vercel" });

  const auth = req.headers.authorization || "";
  const userToken = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const { session, role } = req.body || {};
  if (!userToken || typeof session !== "string" || !["host", "viewer", "guest"].includes(role)) {
    return res.status(400).json({ error: "Missing sign-in or session" });
  }

  // 1. Who is asking? Ask Supabase with the user's own token.
  const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${userToken}` },
  });
  if (!who.ok) return res.status(401).json({ error: "Sign in again" });
  const user = await who.json();
  const uid = user.id;

  // 2. Is the live running? (Read with the user's token, so the database rules apply.)
  const headers = { apikey: SUPABASE_ANON, Authorization: `Bearer ${userToken}` };
  const sr = await fetch(`${SUPABASE_URL}/rest/v1/live_sessions?id=eq.${encodeURIComponent(session)}&select=id,host_id,title,expires_at,ended_at`, { headers });
  const rows = await sr.json();
  const live = Array.isArray(rows) ? rows[0] : null;
  if (!live || live.ended_at || live.expires_at <= Date.now()) return res.status(410).json({ error: "This live has ended" });

  // 3. May this user publish? Host always; a co-host only after accepting the invite.
  let canPublish = false;
  if (role === "host") {
    canPublish = live.host_id === uid;
  } else if (role === "guest") {
    const gr = await fetch(`${SUPABASE_URL}/rest/v1/live_guests?session_id=eq.${encodeURIComponent(session)}&user_id=eq.${encodeURIComponent(uid)}&select=status`, { headers });
    const g = await gr.json();
    canPublish = Array.isArray(g) && g[0] && g[0].status === "accepted";
  }
  if (role === "host" && !canPublish) return res.status(403).json({ error: "Only the host starts this live" });
  if (role === "guest" && !canPublish) return res.status(403).json({ error: "Accept the co-host invite first" });

  const name = (user.user_metadata && (user.user_metadata.name || user.user_metadata.full_name)) || "viewer";
  const token = signLiveKitToken({ apiKey, apiSecret, identity: uid, name: String(name).slice(0, 40), room: session, canPublish });
  return res.status(200).json({ url, token, canPublish, hostId: live.host_id, title: live.title, expiresAt: live.expires_at });
};
