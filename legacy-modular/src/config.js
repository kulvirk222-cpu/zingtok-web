// =====================================================================
//  ZingTok configuration. This is the only file you edit to go live.
// =====================================================================
//
//  REQUIRED (2 keys, the app runs with just these):
//
//  1. Supabase: login, database, video storage
//       supabase.dev > your project > Project Settings > API
//       "Project URL"        -> supabase.url
//       "anon public" key    -> supabase.anonKey
//       SQL Editor: run backend/supabase/schema.sql once
//       Authentication > Email Templates > Magic Link: include {{ .Token }}
//
//  2. Cloudinary: video hosting
//       Dashboard > "Cloud name"                        -> cloudinary.cloudName
//       Settings > Upload > Add upload preset, Unsigned -> cloudinary.uploadPreset
//
//  OPTIONAL: leave a value null and that connector is skipped automatically.
//  Sections below are grouped by what they connect to. Each one activates on its own.
// =====================================================================

export const config = {
  // ----- REQUIRED ---------------------------------------------------------
  supabase: {
    url: null,       // 'https://abcdwxyz.supabase.co'
    anonKey: null,   // the anon PUBLIC key (never the service_role key)
  },
  cloudinary: {
    cloudName: null,     // 'zingtok-prod'
    uploadPreset: null,  // 'zingtok_unsigned'
  },

  // ----- OPTIONAL: database backups (client-direct) ----------------------
  // Firebase web config: Project settings > Your apps.
  firebase: null,  // { apiKey, authDomain, projectId, appId }

  appwrite: {
    endpoint: null,    // 'https://cloud.appwrite.io/v1'
    projectId: null,
    databaseId: null,
    bucketId: null,    // storage bucket for the Appwrite upload backup
    collections: {     // collection ids you created (backend/appwrite/SETUP.md)
      videos: null, reactions: null, comments: null, reports: null, blocks: null,
    },
  },

  pocketbase: {
    url: null,         // 'https://your-app.pockethost.io'  (collections: backend/sql/ and README)
  },

  // ----- OPTIONAL: Cloudflare Worker gateway --------------------------------
  // Holds every secret key (R2, B2, Bunny, Stream, ImageKit, Mux, Neon, Turso, CouchDB, Neo4j).
  // Deploy worker/ (see README), then set the URL and switch on what you configured.
  gateway: {
    url: null,  // 'https://zingtok-gateway.yourname.workers.dev'
    enabled: {
      // upload providers
      r2: false,
      b2: false,
      bunny: false,
      stream: false,
      imagekit: false,
      mux: false,
      // database engines (credentials stay on the Worker)
      db: {
        neon: false,
        turso: false,
        couchdb: false,
        neo4j: false,
      },
    },
  },

  // ImageKit public key (not secret). The private key lives in the Worker.
  imagekit: {
    publicKey: null,  // 'public_xxxxxxxx'
  },

  // ----- Limits (checked on the device before any upload) -----------------
  media: {
    maxBytes: 60 * 1024 * 1024,
    maxSeconds: 60,
    allowedTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
  },

  // Used for Google sign-in on Android. Must match capacitor.config.json appId.
  appScheme: 'com.zingtok.app',
};
