import { config } from '../config.js';

// Reports which required and optional settings are filled in. Nothing here blocks the app:
// missing optional settings just mean that connector is skipped.
export function checkConfig() {
  const has = (v) => typeof v === 'string' && v.trim().length > 0 && !/^YOUR[-_ ]|xxxx/i.test(v);
  const required = [
    { key: 'supabase.url', ok: has(config.supabase.url), help: 'Supabase > Project Settings > API > Project URL' },
    { key: 'supabase.anonKey', ok: has(config.supabase.anonKey), help: 'Supabase > Project Settings > API > anon public key' },
    { key: 'cloudinary.cloudName', ok: has(config.cloudinary.cloudName), help: 'Cloudinary dashboard > Cloud name' },
    { key: 'cloudinary.uploadPreset', ok: has(config.cloudinary.uploadPreset), help: 'Cloudinary > Settings > Upload > unsigned upload preset' },
  ];
  const optional = [
    { key: 'firebase', ok: Boolean(config.firebase), label: 'Firebase backup database' },
    { key: 'appwrite', ok: Boolean(config.appwrite.endpoint), label: 'Appwrite database and storage backup' },
    { key: 'pocketbase', ok: has(config.pocketbase.url), label: 'PocketBase database backup' },
    { key: 'gateway', ok: has(config.gateway.url), label: 'Cloudflare Worker gateway (R2, B2, Bunny, Stream, ImageKit, Mux, Neon, Turso, CouchDB, Neo4j)' },
    { key: 'imagekit', ok: has(config.imagekit.publicKey), label: 'ImageKit upload' },
  ];
  return {
    missingRequired: required.filter((r) => !r.ok),
    optionalOn: optional.filter((o) => o.ok).map((o) => o.label),
    optionalOff: optional.filter((o) => !o.ok).map((o) => o.label),
  };
}

// Logs a readable summary to the browser console. Called once at boot.
export function logConfigReport() {
  const { missingRequired, optionalOn, optionalOff } = checkConfig();
  if (missingRequired.length) {
    console.warn('[ZingTok] Missing required settings in src/config.js:');
    for (const m of missingRequired) console.warn(`  - ${m.key}: ${m.help}`);
    console.warn('The app still runs on this device. Posts stay local until Supabase is set up.');
  } else {
    console.info('[ZingTok] Required settings present (Supabase, Cloudinary).');
  }
  if (optionalOn.length) console.info('[ZingTok] Optional connectors on:', optionalOn.join('; '));
  return { missingRequired, optionalOn, optionalOff };
}
