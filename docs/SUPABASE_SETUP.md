# Supabase setup (about 10 minutes)

You need a free Supabase account. Everything below is done in the Supabase web dashboard.

## 1. Create the project

1. Go to https://supabase.com, sign in, and click **New project**.
2. Pick a name (e.g. `zingtok`), a database password (save it somewhere safe), and the region closest to your users.
3. Wait about two minutes for the project to be ready.

## 2. Copy the two keys into `src/config.js`

1. In the left sidebar, open **Project Settings** (gear icon) > **API**.
2. Copy **Project URL** (looks like `https://abcdwxyz.supabase.co`) and paste it into `supabase.url`.
3. Copy the **anon public** key (a long string starting with `eyJ`) and paste it into `supabase.anonKey`.

Do **not** use the `service_role` key anywhere in the app. It bypasses security.

Also copy your Cloudinary **Cloud name** and **upload preset** into `cloudinary.cloudName` and `cloudinary.uploadPreset` (see README, section "Cloudinary").

## 3. Run the database schema (one time)

1. In the left sidebar, open **SQL Editor** > **New query**.
2. Open `backend/supabase/schema.sql` from this project, select all of it, copy it, and paste it into the editor.
3. Click **Run** (bottom right). It should finish with "Success. No rows returned".

The script is safe to run again if something goes wrong. It creates the tables, row security rules, storage bucket and policies, the account deletion function, and five starter posts.

To check it worked, run this in a new query:

```sql
select count(*) from public.videos;          -- 5 starter posts
select id from public.zt_health;             -- returns 1
select * from storage.buckets where id = 'videos';   -- one row, public = true
```

## 4. Check the email sign-in template contains {{ .Token }}

Sign-in uses a 6 to 8 digit code sent by email. The template must include the code.

1. Open **Authentication** > **Email Templates** (in the left sidebar).
2. Choose **Magic Link**.
3. Make sure the message body contains `{{ .Token }}`. Example body:

   ```
   <h2>Your ZingTok sign-in code</h2>
   <p>Enter this code in the app: <strong>{{ .Token }}</strong></p>
   <p>If you did not ask for this, you can ignore this email.</p>
   ```

4. Click **Save**.

Optional, but do it before public launch: **Project Settings** > **Authentication** > **SMTP settings**, to use your own email sender. The built-in sender is rate-limited.

## 5. Allow the app to return from Google (Android and web)

Only needed if you turn on Google sign-in.

1. **Authentication** > **Providers** > **Google**: enable it and add your Google OAuth client ID and secret (created in Google Cloud Console).
2. **Authentication** > **URL Configuration**: add these to **Redirect URLs**:
   - `http://localhost:8080` (web testing)
   - `com.zingtok.app://callback` (Android)

## 6. Phone sign-in (optional)

Phone codes need an SMS provider. In **Authentication** > **Providers** > **Phone**, enable it and connect an SMS provider such as Twilio (you pay the SMS provider per message).

## 7. Check the app

1. Start the app: `python3 -m http.server 8080` in the project folder.
2. Open http://localhost:8080 and press F12. The console should say "Required settings present".
3. Tap a like. The sign-in sheet should open. Enter your email, press **Send code**, and type the code from the email.

If something fails, look at the browser console (F12). The messages say which key or step is wrong.
