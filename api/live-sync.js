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
    // started_at is stored as milliseconds since 1970 (a number), so the window is a number too.
    const since = Date.now() - 24 * 3600 * 1000;
    const lives = await svcList(`live_sessions?host_id=eq.${encodeURIComponent(uid)}&ended_at=not.is.null&egress_id=not.is.null&started_at=gte.${encodeURIComponent(since)}&select=id,egress_id,started_at&order=started_at.desc&limit=3`);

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
    // Settings summary for the owner: lengths and public names only. The secret itself is never sent.
    const endpoint = (process.env.S3_ENDPOINT || "").trim();
    const config = {
      region: (process.env.S3_REGION || "").trim() || "(missing)",
      bucket: (process.env.S3_BUCKET || "").trim() || "(missing)",
      endpointOk: endpoint === "https://okwvnklmvxutpwoatwiu.supabase.co/storage/v1/s3",
      accessKeyIdLength: (process.env.S3_ACCESS_KEY_ID || "").trim().length,
      secretLength: (process.env.S3_SECRET_ACCESS_KEY || "").trim().length,
    };
    return res.status(200).json({ ok: true, results, config });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
