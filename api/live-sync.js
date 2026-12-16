// Checks the host's recent lives with LiveKit and saves any finished recording to the Live tab.
// Runs when the Profile Live tab opens, so a missed webhook still gets saved, and it reports the real failure reason.
const { getUserId, svcGet, svcList, listEgressFor, finishRecording } = require("../lib/livekit.js");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  const auth = req.headers.authorization || "";
  const userToken = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!userToken) return res.status(400).json({ error: "Sign in first" });

  try {
    const uid = await getUserId(userToken);
    if (!uid) return res.status(401).json({ error: "Sign in again" });
    const lives = await svcList(`live_sessions?host_id=eq.${encodeURIComponent(uid)}&ended_at=not.is.null&egress_id=not.is.null&select=id,egress_id&order=started_at.desc&limit=3`);

    const results = [];
    for (const live of lives) {
      const saved = await svcGet(`videos?live_session_id=eq.${encodeURIComponent(live.id)}&select=id`);
      if (saved) { results.push({ live: live.id, state: "saved" }); continue; }
      const items = await listEgressFor(live.id);
      const rec = items.find((i) => i.egressId === live.egress_id) || items[0];
      if (!rec) { results.push({ live: live.id, state: "not-found", error: "LiveKit has no recording for this live" }); continue; }
      if (rec.status === "EGRESS_COMPLETE") {
        const r = await finishRecording(rec);
        results.push({ live: live.id, state: r === "deleted" ? "deleted" : "saved" });
      } else if (rec.status === "EGRESS_FAILED" || rec.status === "EGRESS_ABORTED") {
        results.push({ live: live.id, state: "failed", error: rec.error || rec.status });
      } else {
        results.push({ live: live.id, state: "processing", error: rec.status });
      }
    }
    return res.status(200).json({ ok: true, results });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
