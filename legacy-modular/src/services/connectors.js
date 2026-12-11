// Connector registry in failover order. Status reflects the code in this build.
// wired   = real adapter code, used at runtime when its key or URL is set in src/config.js
// local   = on-device fallback, always available
// gateway = runs in the Cloudflare Worker, enabled in config.gateway
export const connectorChains = {
  database: [
    { id: 'supabase', status: 'wired' },
    { id: 'firebase', status: 'wired (no reports or blocks)' },
    { id: 'appwrite', status: 'wired (client-direct)' },
    { id: 'pocketbase', status: 'wired (client-direct)' },
    { id: 'neon', status: 'gateway' },
    { id: 'turso', status: 'gateway' },
    { id: 'couchdb', status: 'gateway' },
    { id: 'neo4j', status: 'gateway' },
    { id: 'on-device-outbox', status: 'local' },
    { id: 'mongodb-atlas', status: 'not built (see README)' },
    { id: 'cockroachdb', status: 'not built (see README)' },
  ],
  media: [
    { id: 'cloudinary', status: 'wired' },
    { id: 'cloudflare-r2', status: 'gateway' },
    { id: 'backblaze-b2', status: 'gateway' },
    { id: 'bunny-net', status: 'gateway' },
    { id: 'imagekit', status: 'gateway' },
    { id: 'supabase-storage', status: 'wired' },
    { id: 'appwrite-storage', status: 'wired' },
    { id: 'cloudflare-stream', status: 'gateway' },
    { id: 'mux', status: 'gateway' },
  ],
  auth: [
    { id: 'supabase-auth (email, phone, google)', status: 'wired' },
    { id: 'firebase-auth', status: 'not built' },
  ],
  liveStreaming: [
    { id: 'zegocloud', status: 'not built' },
    { id: 'agora', status: 'not built' },
    { id: 'livekit', status: 'not built' },
  ],
  arEffects: [
    { id: 'deepar', status: 'not built' },
    { id: 'banuba', status: 'not built' },
    { id: 'mediapipe', status: 'not built' },
  ],
  payments: [
    { id: 'google-play-billing', status: 'not built' },
    { id: 'storekit', status: 'not built' },
    { id: 'stripe', status: 'not built' },
  ],
  ads: [
    { id: 'admob', status: 'not built' },
    { id: 'meta-audience-network', status: 'not built' },
  ],
};
