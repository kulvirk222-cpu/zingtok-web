// Public settings for the app. Only values that are safe to show in the browser belong here.
// The Google Client ID is public. The Client Secret is never returned by this function.
module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ googleClientId: process.env.GOOGLE_CLIENT_ID || "" });
};
