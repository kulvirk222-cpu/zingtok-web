// Read-only check: asks LiveKit for the latest recordings with the server's current credentials and reports
// their status and any error text. No secret is shown: only short key prefixes, ids, statuses and error messages.
const { egressCall } = require("../lib/livekit");

module.exports = async (req, res) => {
  const key = (process.env.LIVEKIT_API_KEY || "").trim();
  const s3key = (process.env.S3_ACCESS_KEY_ID || "").trim();
  const out = {
    url_set: Boolean((process.env.LIVEKIT_URL || "").trim()),
    api_key_starts_with: key ? key.slice(0, 6) : "(missing)",
    api_secret_set: Boolean((process.env.LIVEKIT_API_SECRET || "").trim()),
    s3_bucket: (process.env.S3_BUCKET || "").trim() || "(missing)",
    s3_endpoint_host: (() => { try { return new URL((process.env.S3_ENDPOINT || "").trim()).host; } catch (e) { return "(invalid)"; } })(),
    s3_key_starts_with: s3key ? s3key.slice(0, 4) : "(missing)",
    list_egress: null,
  };
  try {
    const r = await egressCall("ListEgress", {});
    const items = r.items || [];
    out.list_egress = "ok";
    out.recordings_listed = items.length;
    out.latest = items
      .slice()
      .sort((a, b) => Number(b.started_at || 0) - Number(a.started_at || 0))
      .slice(0, 5)
      .map((e) => ({
        id: String(e.egress_id || "").slice(0, 12),
        room: e.room_name,
        status: e.status,
        started: e.started_at ? new Date(Number(e.started_at) / 1e6).toISOString() : null,
        error: e.error ? String(e.error).slice(0, 200) : null,
      }));
  } catch (e) {
    out.list_egress = "error";
    out.error = String((e && e.message) || e).slice(0, 300);
  }
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json(out);
};
