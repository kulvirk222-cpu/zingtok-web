// Checks the host's recent lives with LiveKit and saves any finished server recording to the Live tab.
// Only exposes S3 configuration summary to requests carrying ADMIN_CHECK_TOKEN.
const {
  getUserId, svcGet, svcList, listEgressFor, egressIdOf,
  finishRecording, finishFromStorage, s3Summary, isAdminCheckRequest, isServerEgressEnabled,
} = require("../lib/livekit.js");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  const auth = req.headers.authorization || "";
  const userToken = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!userToken) return res.status(400).json({ error: "Sign in first" });

  try {
    const uid = await getUserId(userToken);
    if (!uid) return res.status(401).json({ error: "Sign in again" });
    const mode = isServerEgressEnabled() ? "server" : "client";

    // started_at is stored as milliseconds since 1970 (a number), so the window is a number too.
    const since = Date.now() - 24 * 3600 * 1000;
    const lives = await svcList(`live_sessions?host_id=eq.${encodeURIComponent(uid)}&ended_at=not.is.null&egress_id=not.is.null&started_at=gte.${encodeURIComponent(since)}&select=id,egress_id,started_at&order=started_at.desc&limit=3`);

    const results = [];
    for (const live of lives) {
      const saved = await svcGet(`videos?live_session_id=eq.${encodeURIComponent(live.id)}&select=id`);
      if (saved) { results.push({ live: live.id, state: "saved" }); continue; }
      const items = await listEgressFor(live.id).catch(() => []);
      const rec = items.find((i) => egressIdOf(i) === live.egress_id) || items[0];
      if (!rec) {
        const r = await finishFromStorage(live.id, live.egress_id).catch((e) => "error: " + e.message);
        if (r === "saved" || r === "duplicate") results.push({ live: live.id, state: "saved" });
        else results.push({ live: live.id, state: "not-found", error: "Recording not available yet" });
        continue;
      }
      if (rec.status === "EGRESS_COMPLETE") {
        const r = await finishRecording(rec);
        results.push({ live: live.id, state: r === "deleted" ? "deleted" : "saved" });
      } else if (rec.status === "EGRESS_FAILED" || rec.status === "EGRESS_ABORTED") {
        results.push({ live: live.id, state: "failed", error: rec.error || rec.status });
      } else {
        results.push({ live: live.id, state: "processing", error: rec.status });
      }
    }
    const payload = { ok: true, mode, results };
    if (isAdminCheckRequest(req)) payload.config = s3Summary();
    return res.status(200).json(payload);
  } catch (err) {
    console.warn("live-sync failed:", err.message);
    return res.status(500).json({ error: "Could not check recordings" });
  }
};
