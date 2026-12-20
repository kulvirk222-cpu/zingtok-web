// Starts the server recording of one live (one MP4 file, written straight to Storage).
const { egressCall, getUserId, svcGet, svcPatch, recordingPath, s3Endpoint } = require("../lib/livekit.js");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { console.warn("live-start rejected", 405, "Use POST", "sid=" + String(req.body && req.body.session).slice(0,8)); return res.status(405).json({ error: "Use POST" }); }
  const auth = req.headers.authorization || "";
  const userToken = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const sid = req.body && req.body.session;
  if (!userToken || typeof sid !== "string") { console.warn("live-start rejected", 400, "Missing sign-in or session", "sid=" + String(req.body && req.body.session).slice(0,8)); return res.status(400).json({ error: "Missing sign-in or session" }); }

  console.log("live-start start", "token=" + (userToken ? "yes" : "no"), "sid=" + sid.slice(0, 8));
  try {
    const uid = await getUserId(userToken);
    if (!uid) { console.warn("live-start rejected", 401, "Sign in again", "sid=" + String(req.body && req.body.session).slice(0,8)); return res.status(401).json({ error: "Sign in again" }); }
    const live = await svcGet(`live_sessions?id=eq.${encodeURIComponent(sid)}&select=id,host_id,ended_at,egress_id,restream_egress_id`);
    if (!live || live.host_id !== uid) { console.warn("live-start rejected", 403, "Only the host can record this live", "sid=" + String(req.body && req.body.session).slice(0,8)); return res.status(403).json({ error: "Only the host can record this live" }); }
    if (live.ended_at) { console.warn("live-start rejected", 410, "This live has ended", "sid=" + String(req.body && req.body.session).slice(0,8)); return res.status(410).json({ error: "This live has ended" }); }
    if (live.egress_id) return res.status(200).json({ ok: true, egress_id: live.egress_id, already: true });

    // Restream (optional): a separate LiveKit output that pushes the live to Restream over RTMP.
    // It runs on its own, so a problem with the file recording never stops the stream, and the reverse is also true.
    let restreamEgressId = null;
    let restreamError = null;
    const rtmpUrl = (process.env.RESTREAM_RTMP_URL || "").trim();
    if (rtmpUrl) {
      try {
        const rs = await egressCall("StartRoomCompositeEgress", {
          room_name: sid,
          layout: "speaker",
          options: { preset: "H264_720P_30" },
          stream_outputs: [{ protocol: "RTMP", urls: [rtmpUrl] }],
        });
        restreamEgressId = rs.egress_id;
      } catch (err) {
        restreamError = err.message;
      }
    }

    const path = recordingPath(uid, sid);
    const info = await egressCall("StartRoomCompositeEgress", {
      room_name: sid,
      layout: "speaker",
      options: { width: 720, height: 1280, framerate: 30 },
      file_outputs: [{
        file_type: "MP4",
        filepath: path,
        s3: {
          access_key: (process.env.S3_ACCESS_KEY_ID || "").trim(),
          secret: (process.env.S3_SECRET_ACCESS_KEY || "").trim(),
          region: (process.env.S3_REGION || "").trim(),
          endpoint: s3Endpoint(),
          bucket: (process.env.S3_BUCKET || "").trim(),
          force_path_style: true,
        },
      }],
    });
    console.log("live-start egress started", info.egress_id);
    await svcPatch(`live_sessions?id=eq.${encodeURIComponent(sid)}`, {
      egress_id: info.egress_id,
      keep_recording: true,
      restream_egress_id: restreamEgressId,
    });
    return res.status(200).json({
      ok: true,
      egress_id: info.egress_id,
      restream: restreamEgressId ? "started" : rtmpUrl ? "failed" : "not-configured",
      restream_error: restreamError,
    });
  } catch (err) {
    { console.warn("live-start rejected", 500, err.message, "sid=" + String(req.body && req.body.session).slice(0,8)); return res.status(500).json({ error: err.message }); }
  }
};
