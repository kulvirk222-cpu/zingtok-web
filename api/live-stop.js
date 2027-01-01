// Ends the live session and stops server recording if one was started.
// Always marks ended_at in the database even if StopEgress errors (e.g., already ended/failed).
const { egressCall, egressIdOf, getUserId, svcGet, svcPatch, listEgressFor } = require("../lib/livekit.js");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  const auth = req.headers.authorization || "";
  const userToken = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const sid = req.body && req.body.session;
  const keep = !(req.body && req.body.keep === false);
  if (!userToken || typeof sid !== "string" || !sid.trim()) {
    return res.status(400).json({ error: "Missing sign-in or session" });
  }

  try {
    const uid = await getUserId(userToken);
    if (!uid) return res.status(401).json({ error: "Sign in again" });
    const live = await svcGet(`live_sessions?id=eq.${encodeURIComponent(sid)}&select=id,host_id,egress_id,restream_egress_id`);
    if (!live || live.host_id !== uid) return res.status(403).json({ error: "Only the host can end this live" });

    let stopError = null;
    if (live.egress_id) {
      // LiveKit needs a few seconds to start the recorder. Wait briefly (at most ~4s) for it to be active before stopping.
      for (let i = 0; i < 4; i++) {
        const items = await listEgressFor(sid).catch(() => []);
        const rec = items.find((x) => egressIdOf(x) === live.egress_id);
        if (!rec || rec.status !== "EGRESS_STARTING") break;
        await new Promise((r) => setTimeout(r, 1000));
      }
      await egressCall("StopEgress", { egress_id: live.egress_id }).catch((e) => {
        stopError = e.message;
        console.warn("live-stop StopEgress failed:", e.message);
      });
    }
    // Stop the Restream output too (if it was started). A failure here must not block ending the live.
    if (live.restream_egress_id) {
      await egressCall("StopEgress", { egress_id: live.restream_egress_id }).catch((e) => {
        console.warn("live-stop restream StopEgress failed:", e.message);
      });
    }
    // Always mark the live ended so it never gets stuck in "live now".
    await svcPatch(`live_sessions?id=eq.${encodeURIComponent(sid)}`, { ended_at: Date.now(), keep_recording: keep });
    return res.status(200).json({ ok: true, keep, stop_warning: stopError ? "recording-already-stopped" : null });
  } catch (err) {
    console.warn("live-stop failed:", err.message);
    return res.status(500).json({ error: "Could not end the live session" });
  }
};
