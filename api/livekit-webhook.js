// LiveKit calls this when a recording file is finished (egress_ended).
// It checks the signature, then saves the video to the host's Profile > Live tab (or deletes it if the host chose Delete).
const { checkWebhook, finishRecording, finishFromStorage, listEgressFor, egressIdOf, roomNameOf } = require("../lib/livekit.js");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  // Read the exact body bytes (the signature is over these bytes).
  let raw = "";
  if (typeof req.body === "string") raw = req.body;
  else if (Buffer.isBuffer(req.body)) raw = req.body.toString("utf8");
  if (!raw) for await (const chunk of req) raw += chunk;

  const check = checkWebhook(req.headers.authorization, raw);
  let body;
  try { body = JSON.parse(raw); } catch { return res.status(400).json({ error: "Bad body" }); }
  console.log("Webhook event:", body.event, check.claims ? "(signature ok)" : "(signature not checked: " + check.error + ")");
  if (body.event !== "egress_ended") return res.status(200).json({ ok: true, ignored: body.event });

  let info;
  if (check.claims) {
    info = body.egressInfo || body.egress_info || {};
  } else {
    // The signature cannot be checked. Do NOT trust the body directly:
    // ask LiveKit directly with our own key and use only its answer.
    const egr = body.egressInfo || body.egress_info || {};
    const egrRoom = roomNameOf(egr);
    const egrId = egressIdOf(egr);
    if (!egrRoom || !egrId) return res.status(200).json({ ok: true, ignored: "no room" });
    const items = await listEgressFor(egrRoom).catch((e) => { console.error("ListEgress failed:", e.message); return []; });
    info = items.find((i) => egressIdOf(i) === egrId);
    if (!info) {
      const r = await finishFromStorage(egrRoom, egrId).catch((e) => "error: " + e.message);
      console.log("Recording", egrRoom, "not listed by LiveKit; storage check ->", r);
      return res.status(200).json({ ok: true, result: r });
    }
  }

  const infoRoom = roomNameOf(info);
  if (!infoRoom) return res.status(200).json({ ok: true, ignored: "no room" });
  if (info.status && info.status !== "EGRESS_COMPLETE") {
    console.error("Recording did not complete:", infoRoom, info.status, info.error);
    return res.status(200).json({ ok: true, status: info.status });
  }
  try {
    const result = await finishRecording(info);
    console.log("Recording", infoRoom, "->", result);
    return res.status(200).json({ ok: true, result });
  } catch (err) {
    console.error("Saving the live video failed:", err.message);
    return res.status(500).json({ error: "Could not save live video" });
  }
};

// Vercel must not parse the body before we read it, because the signature is over the exact bytes.
module.exports.config = { api: { bodyParser: false } };
