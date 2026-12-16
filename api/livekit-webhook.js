// LiveKit calls this when a recording file is finished (egress_ended).
// It checks the signature, then saves the video to the host's Profile > Live tab (or deletes it if the host chose Delete).
const { checkWebhook, finishRecording } = require("../lib/livekit.js");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  // Read the exact body bytes (the signature is over these bytes).
  let raw = "";
  if (typeof req.body === "string") raw = req.body;
  else if (Buffer.isBuffer(req.body)) raw = req.body.toString("utf8");
  if (!raw) for await (const chunk of req) raw += chunk;

  const check = checkWebhook(req.headers.authorization, raw);
  if (!check.claims) {
    console.error("Webhook rejected:", check.error);
    return res.status(401).json({ error: "Bad signature", reason: check.error });
  }
  let body;
  try { body = JSON.parse(raw); } catch { return res.status(400).json({ error: "Bad body" }); }
  console.log("Webhook event:", body.event);
  if (body.event !== "egress_ended") return res.status(200).json({ ok: true, ignored: body.event });

  const info = body.egressInfo || {};
  if (!info.roomName) return res.status(200).json({ ok: true, ignored: "no room" });
  if (info.status !== "EGRESS_COMPLETE") {
    console.error("Recording did not complete:", info.roomName, info.status, info.error);
    return res.status(200).json({ ok: true, status: info.status });
  }
  try {
    const result = await finishRecording(info);
    console.log("Recording", info.roomName, "->", result);
    return res.status(200).json({ ok: true, result });
  } catch (err) {
    console.error("Saving the live video failed:", err.message);
    return res.status(500).json({ error: err.message });
  }
};

// Vercel must not parse the body before we read it, because the signature is over the exact bytes.
module.exports.config = { api: { bodyParser: false } };
