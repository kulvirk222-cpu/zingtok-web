// Starts the server recording of one live (one MP4 file, written straight to Storage).
const { egressCall, getUserId, svcGet, svcPatch, recordingPath } = require("../lib/livekit.js");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  const auth = req.headers.authorization || "";
  const userToken = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const sid = req.body && req.body.session;
  if (!userToken || typeof sid !== "string") return res.status(400).json({ error: "Missing sign-in or session" });

  try {
    const uid = await getUserId(userToken);
    if (!uid) return res.status(401).json({ error: "Sign in again" });
    const live = await svcGet(`live_sessions?id=eq.${encodeURIComponent(sid)}&select=id,host_id,ended_at,egress_id`);
    if (!live || live.host_id !== uid) return res.status(403).json({ error: "Only the host can record this live" });
    if (live.ended_at) return res.status(410).json({ error: "This live has ended" });
    if (live.egress_id) return res.status(200).json({ ok: true, egress_id: live.egress_id, already: true });

    const path = recordingPath(uid, sid);
    const info = await egressCall("StartRoomCompositeEgress", {
      room_name: sid,
      layout: "speaker",
      options: { preset: "H264_720P_30" },
      file_outputs: [{
        file_type: "MP4",
        filepath: path,
        s3: {
          access_key: (process.env.S3_ACCESS_KEY_ID || "").trim(),
          secret: (process.env.S3_SECRET_ACCESS_KEY || "").trim(),
          region: (process.env.S3_REGION || "").trim(),
          endpoint: (process.env.S3_ENDPOINT || "").trim(),
          bucket: (process.env.S3_BUCKET || "").trim(),
          force_path_style: true,
        },
      }],
    });
    await svcPatch(`live_sessions?id=eq.${encodeURIComponent(sid)}`, { egress_id: info.egress_id, keep_recording: true });
    return res.status(200).json({ ok: true, egress_id: info.egress_id });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
