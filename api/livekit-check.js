// Read-only check: asks LiveKit to list recordings with the server's current credentials and reports the answer.
// Shows only the key's first 6 characters (to compare with LiveKit's key list), never the secret.
const { egressCall } = require("../lib/livekit");

module.exports = async (req, res) => {
  const key = (process.env.LIVEKIT_API_KEY || "").trim();
  const out = {
    url_set: Boolean((process.env.LIVEKIT_URL || "").trim()),
    api_key_starts_with: key ? key.slice(0, 6) : "(missing)",
    api_secret_set: Boolean((process.env.LIVEKIT_API_SECRET || "").trim()),
    list_egress: null,
  };
  try {
    const r = await egressCall("ListEgress", {});
    out.list_egress = "ok";
    out.recordings_listed = (r.items || []).length;
  } catch (e) {
    out.list_egress = "error";
    out.error = String((e && e.message) || e).slice(0, 300);
  }
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json(out);
};
