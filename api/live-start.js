// Starts recording for one live.
// Cost-saving default: when ENABLE_SERVER_EGRESS is not "true", returns mode: "client" so the browser
// records locally with MediaRecorder at $0 LiveKit Egress cost.
// When ENABLE_SERVER_EGRESS=true, starts LiveKit RoomCompositeEgress writing one MP4 straight to S3/Storage.
const { egressCall, egressIdOf, getUserId, svcGet, svcPatch, recordingPath, s3Endpoint, isServerEgressEnabled } = require("../lib/livekit.js");

const startingLocks = new Set();

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });

  const auth = req.headers.authorization || "";
  const userToken = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const sid = req.body && req.body.session;
  if (!userToken || typeof sid !== "string" || !sid.trim()) {
    return res.status(400).json({ error: "Missing sign-in or session" });
  }

  let lockHeld = false;
  let restreamEgressId = null;

  try {
    const uid = await getUserId(userToken);
    if (!uid) return res.status(401).json({ error: "Sign in again" });

    const live = await svcGet(`live_sessions?id=eq.${encodeURIComponent(sid)}&select=id,host_id,ended_at,egress_id,restream_egress_id`);
    if (!live || live.host_id !== uid) return res.status(403).json({ error: "Only the host can record this live" });
    if (live.ended_at) return res.status(410).json({ error: "This live has ended" });
    if (live.egress_id) return res.status(200).json({ ok: true, mode: "server", egress_id: live.egress_id, already: true });

    const serverEgress = isServerEgressEnabled();
    const rtmpUrl = (process.env.RESTREAM_RTMP_URL || "").trim();

    // Free default path: no LiveKit Egress minutes consumed.
    if (!serverEgress && !rtmpUrl) {
      return res.status(200).json({
        ok: true,
        mode: "client",
        egress: "disabled",
        restream: "not-configured",
      });
    }

    if (startingLocks.has(sid)) {
      return res.status(200).json({ ok: true, mode: "server", already: true, pending: true });
    }
    startingLocks.add(sid);
    lockHeld = true;

    // Restream (optional): separate LiveKit output to RTMP. Runs only if RESTREAM_RTMP_URL is set.
    let restreamError = null;
    if (rtmpUrl) {
      try {
        const rs = await egressCall("StartRoomCompositeEgress", {
          room_name: sid,
          layout: "speaker",
          preset: "H264_720P_30",
          stream_outputs: [{ protocol: "RTMP", urls: [rtmpUrl] }],
        });
        restreamEgressId = egressIdOf(rs) || null;
      } catch (err) {
        restreamError = err.message;
        console.warn("live-start restream failed:", err.message);
      }
    }

    if (!serverEgress) {
      if (restreamEgressId) {
        await svcPatch(`live_sessions?id=eq.${encodeURIComponent(sid)}`, { restream_egress_id: restreamEgressId });
      }
      return res.status(200).json({
        ok: true,
        mode: "client",
        egress: "disabled",
        restream: restreamEgressId ? "started" : rtmpUrl ? "failed" : "not-configured",
        restream_error: restreamError,
      });
    }

    const s3Key = (process.env.S3_ACCESS_KEY_ID || "").trim();
    const s3Secret = (process.env.S3_SECRET_ACCESS_KEY || "").trim();
    const s3Bucket = (process.env.S3_BUCKET || "").trim();
    const s3Url = s3Endpoint();
    if (!s3Key || !s3Secret || !s3Bucket || !s3Url) {
      if (restreamEgressId) await egressCall("StopEgress", { egress_id: restreamEgressId }).catch(() => {});
      restreamEgressId = null;
      return res.status(200).json({
        ok: true,
        mode: "client",
        egress: "missing-s3-config",
        restream: "not-configured",
      });
    }

    const path = recordingPath(uid, sid);
    const info = await egressCall("StartRoomCompositeEgress", {
      room_name: sid,
      layout: "speaker",
      advanced: { width: 720, height: 1280, framerate: 30 },
      file_outputs: [{
        file_type: "MP4",
        filepath: path,
        s3: {
          access_key: s3Key,
          secret: s3Secret,
          region: (process.env.S3_REGION || "").trim(),
          endpoint: s3Url,
          bucket: s3Bucket,
          force_path_style: true,
        },
      }],
    });
    const egressId = egressIdOf(info);
    await svcPatch(`live_sessions?id=eq.${encodeURIComponent(sid)}`, {
      egress_id: egressId,
      keep_recording: true,
      restream_egress_id: restreamEgressId,
    });
    const restreamStarted = Boolean(restreamEgressId);
    restreamEgressId = null; // saved in DB; live-stop owns cleanup now
    return res.status(200).json({
      ok: true,
      mode: "server",
      egress_id: egressId,
      restream: restreamStarted ? "started" : rtmpUrl ? "failed" : "not-configured",
      restream_error: restreamError,
    });
  } catch (err) {
    // Prevent orphaned restream egress when file recording fails after restream already started.
    if (restreamEgressId) {
      await egressCall("StopEgress", { egress_id: restreamEgressId }).catch(() => {});
    }
    console.warn("live-start failed:", err.message);
    return res.status(500).json({ error: "Could not start live recording" });
  } finally {
    if (lockHeld) startingLocks.delete(sid);
  }
};
