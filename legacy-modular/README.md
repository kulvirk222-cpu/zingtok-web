# ZingTok

A colourful short-video app: sign in, upload a video, watch the vertical feed, like, save, comment, search, report, block, and manage your profile. Runs fully on the device with no backend, and connects to cloud services as you add their keys.

## Quick start

```bash
cd zingtok
python3 -m http.server 8080
```

Open http://localhost:8080. Without keys the app runs on the device.

## Go live: the two required keys

1. **Supabase** (login, database, storage). Full steps: `docs/SUPABASE_SETUP.md`.
   Paste the Project URL and anon key into `src/config.js` under `supabase`.
   Run `backend/supabase/schema.sql` once in the SQL Editor.
2. **Cloudinary** (video hosting). In `src/config.js` under `cloudinary`:
   - `cloudName`: Dashboard > Cloud name
   - `uploadPreset`: Settings > Upload > Add upload preset, set **Signing mode: Unsigned**, then copy its name

On startup the browser console reports anything still missing (`src/services/configCheck.js`).

## Optional connectors

Each one turns on by itself when its setting is filled in. Leave a setting empty and that connector is skipped; the app keeps working.

| Connector | Where to set it | What you need |
|---|---|---|
| Firebase database backup | `firebase` | Web app config from Firebase console |
| Appwrite database and storage backup | `appwrite` | Endpoint, project ID, database ID, collection IDs (`backend/appwrite/SETUP.md`) |
| PocketBase database backup | `pocketbase.url` | Your PocketBase URL and collections with the fields in `shared/store-ops.js` |
| ImageKit upload | `imagekit.publicKey` + gateway | Public key here, private key in the Worker |
| Gateway (R2, Backblaze B2, Bunny, Stream, ImageKit, Mux, Neon, Turso, CouchDB, Neo4j) | `gateway` | Deploy `worker/`, set its URL and the `enabled` switches |

### Deploy the gateway (optional)

The gateway is a Cloudflare Worker. It holds all secret keys for the services above, so none ship in the app. Fill in non-secret values in `worker/wrangler.toml`, then:

```bash
cd worker
npx wrangler login
npx wrangler secret put SOME_NAME     # repeat for each secret listed in wrangler.toml
npx wrangler deploy
```

Put the deployed URL in `src/config.js` under `gateway.url`, and switch on what you set up under `gateway.enabled`.

## How it works

- **Sign-in:** email code, phone code (SMS), or Google, through Supabase Auth. Posting, liking, commenting and reporting ask for sign-in first.
- **Upload chain (first success wins):** Cloudinary, Cloudflare R2, Backblaze B2, Bunny.net, ImageKit, Supabase Storage, Appwrite Storage, Cloudflare Stream, Mux. Videos are checked on the device first: MP4, WebM or MOV, up to 60 MB, up to 60 seconds.
- **Database chain (first success wins):** Supabase, Firebase, Appwrite, PocketBase, then gateway engines (Neon, Turso, CouchDB, Neo4j). If all are down, reads come from the device and writes are queued in the outbox and synced later. Writes the server refuses for good are not queued.
- **Failover:** a provider that fails three times in a row is skipped for one minute. Errors another provider cannot fix (sign-in needed, invalid input) stop immediately.
- **Moderation:** report any video, comment or account, and block creators. Blocked creators disappear from the feed, comments, and inbox at once. Reports are stored for review and are not visible to the reporter.
- **Security:** row-level security (users can only write their own rows); storage folders per user; the Worker verifies the session and refuses to act for anyone else; the app's Content Security Policy only loads scripts from itself and two pinned CDNs; account deletion removes posts, comments, likes, reports, blocks and video files.

## Project layout

```
zingtok/
├─ index.html                       entry page and Content Security Policy
├─ src/
│  ├─ config.js                     ALL settings (edit this)
│  ├─ main.js                       boot, feed actions, sign-in gating, sync
│  ├─ navigation.js                 feed and screen switching
│  ├─ components/                   feed (playback), nav, sheet, icons, dom helpers
│  ├─ screens/                      create, discover, profile, inbox, comments, sign-in, moderation
│  ├─ services/
│  │  ├─ auth.js                    email, phone, Google sign-in; handle; account deletion
│  │  ├─ configCheck.js             reports missing settings
│  │  ├─ router.js                  failover router and error rules
│  │  ├─ connectors.js              registry of every connector and its status
│  │  ├─ moderation.js, gate.js     reports, blocks, sign-in gate
│  │  ├─ data/                      database providers, outbox, index
│  │  └─ media/                     upload providers and router
│  ├─ state/                        session (identity) and blocks
│  └─ styles/                       app.css, screens.css
├─ shared/store-ops.js              the data operations, shared by browser and Worker
├─ backend/
│  ├─ supabase/schema.sql           Supabase: tables, RLS, storage, account deletion
│  ├─ sql/portable-schema.sql       Neon and Turso tables
│  └─ appwrite/SETUP.md             Appwrite collections
├─ worker/                          Cloudflare Worker gateway (wrangler.toml, src/)
├─ tests/                           automated tests (see below)
├─ docs/                            Supabase setup, Play Store guide, privacy policy template
├─ resources/                       app icon and splash screen
├─ capacitor.config.json, package.json, scripts/   Android packaging
└─ .github/workflows/               Supabase keep-alive (every 3 days)
```

## Tests

```bash
node --test tests/ops.test.mjs tests/worker.test.mjs tests/client.test.mjs
```

- `ops.test.mjs` runs the data operations on memory, SQLite and (if `PG_URL` is set) Postgres.
- `worker.test.mjs` runs the Worker's Turso path on real SQLite, its Neon path on Postgres (with `PG_URL`), and CouchDB against a fake server. Neo4j is only checked for request shape.
- `client.test.mjs` checks failover, the outbox, offline writes and block filtering.
- `rls_test.py` checks the Supabase schema on a real Postgres (31 checks). It drops the public schema, so point `PG_URL` at a throwaway database only.

Postgres-based tests need `npm install pg` (dev only).

## Status

**Tested here:** all 57 Node tests pass; all 31 Supabase security checks pass on Postgres, including the old account-deletion bug being reproduced and the fix working; all JavaScript, SQL, YAML and TOML parse.

**Needs your accounts to test:** Supabase, Cloudinary, Firebase, Appwrite, PocketBase, the Cloudflare Worker, ImageKit, Mux, Neon, Turso, CouchDB, Neo4j, Google and phone sign-in. The code for each is written and registered, but I could not reach these services from here.

**Not built:** MongoDB Atlas and CockroachDB adapters (their only browser-safe interfaces are deprecated or need a TCP driver that cannot be verified here), live streaming, AR filters, payments, ads, server-side transcoding, and a moderator dashboard for reviewing reports.
