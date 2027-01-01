// Minimal, safe service worker for ZingTok PWA / Play Store (TWA) installability.
// Never caches API routes, auth tokens, Supabase requests, or video streams.
const CACHE = "zingtok-shell-v1";
const SHELL = ["/manifest.json", "/assets/icon.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  // Network-first for HTML/assets; fallback only to cached shell icons/manifest.
  event.respondWith(fetch(req).catch(() => caches.match(req)));
});
