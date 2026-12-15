// LiveKit calls this when a recording file is finished (egress_ended).
// It checks the signature, then saves the video to the host's Profile > Live tab (or deletes it if the host chose Delete).
const crypto = require("crypto");
const { verifyWebhook, svcGet, svcInsert, publicVideoUrl, recordingPath, svcHeaders, SUPABASE_URL } = require("../lib/livekit.js");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  // Read the exact body bytes (the signature is over these bytes).
  let raw = "";
  for await (const chunk of req) raw += chunk;

  const claims = verifyWebhook(req.headers.authorization, raw);
  if (!claims) return res.status(401).json({ error: "Bad signature" });

  let body;
  try { body = JSON.parse(raw); } catch { return res.status(400).json({ error: "Bad body" }); }
  if (body.event !== "egress_ended") return res.status(200).json({ ok: true, ignored: body.event });

  const info = body.egressInfo || {};
  const sid = info.roomName;
  if (!sid) return res.status(200).json({ ok: true, ignored: "no room" });
  if (info.status !== "EGRESS_COMPLETE") {
    console.error("Recording did not complete:", info.status, info.error);
    return res.status(200).json({ ok: true, status: info.status });
  }

  try {
    const live = await svcGet(`live_sessions?id=eq.${encodeURIComponent(sid)}&select=id,host_id,title,keep_recording`);
    if (!live) return res.status(200).json({ ok: true, ignored: "unknown live" });
    const path = recordingPath(live.host_id, sid);

    if (!live.keep_recording) {
      // Delete: remove the file from Storage, nothing goes to the Profile.
      await fetch(`${SUPABASE_URL}/storage/v1/object/videos/${path}`, { method: "DELETE", headers: svcHeaders() });
      return res.status(200).json({ ok: true, deleted: true });
    }

    // Save: one video row for this live, linked to the host's Profile. Duplicates are skipped.
    const dup = await svcGet(`videos?live_session_id=eq.${encodeURIComponent(sid)}&select=id`);
    if (dup) return res.status(200).json({ ok: true, duplicate: true });

    const file = (info.fileResults || info.file_results || [])[0] || {};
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
      duration_seconds: Math.round(Number(file.duration || 0) / 1e9),
      file_size: Number(file.size || 0),
    });
    return res.status(200).json({ ok: true, saved: true });
  } catch (err) {
    console.error("Saving the live video failed:", err.message);
    return res.status(500).json({ error: err.message });
  }
};
