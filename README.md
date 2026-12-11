# ZingTok

Short-video web app, live at https://zingtok-web-app2-f0ab.vercel.app

- `index.html`: the complete app (one file). Backends: Supabase only (auth, database, storage, realtime).
- `backend/supabase/schema.sql`: database, row security, storage policies, account deletion. Run once in the Supabase SQL Editor.
- `backend/supabase/migration-*.sql`: later changes, in the order they were applied.
- `docs/`: Supabase setup, Play Store guide, privacy policy template.
- `legacy-modular/`: the earlier multi-file version (Firebase, Cloudinary and gateway adapters). Not used by the live app; kept for reference.

Keys in `index.html` are public client keys. Access control is in Supabase row-level security.
