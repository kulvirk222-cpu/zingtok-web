// Admin-only read-only check for LiveKit Egress credentials.
// Requires Authorization: Bearer <ADMIN_CHECK_TOKEN> (returns 403 if unset or wrong).
const { egressCall, egressIdOf, roomNameOf, isAdminCheckRequest, isServerEgressEnabled } = require("../lib/livekit.js");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!isAdminCheckRequest(req)) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const key = (process.env.LIVEKIT_API_KEY || "").trim();
  const s3key = (process.env.S3_ACCESS_KEY_ID || "").trim();
  const out = {
    server_egress_enabled: isServerEgressEnabled(),
    url_set: Boolean((process.env.LIVEKIT_URL || "").trim()),
    api_key_starts_with: key ? key.slice(0, 6) : "(missing)",
    api_secret_set: Boolean((process.env.LIVEKIT_API_SECRET || "").trim()),
    s3_bucket: (process.env.S3_BUCKET || "").trim() || "(missing)",
    s3_endpoint_host: (() => { try { return new URL((process.env.S3_ENDPOINT || "").trim()).host; } catch { return "(invalid)"; } })(),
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
      .sort((a, b) => Number(b.started_at || b.startedAt || 0) - Number(a.started_at || a.startedAt || 0))
      .slice(0, 5)
      .map((e) => ({
        id: String(egressIdOf(e)).slice(0, 12),
        room: roomNameOf(e),
        status: e.status,
        started: (e.started_at || e.startedAt) ? new Date(Number(e.started_at || e.startedAt) / 1e6).toISOString() : null,
        error: e.error ? String(e.error).slice(0, 200) : null,
      }));
  } catch (e) {
    out.list_egress = "error";
    out.error = String((e && e.message) || e).slice(0, 300);
  }
  return res.status(200).json(out);
};
