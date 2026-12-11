# Sign-in setup (Supabase and Google Cloud)

The app supports: Continue with Google, email code (6 digits, typed in the app), phone code (SMS), guest mode.
After the first sign-in, a new account picks a name (and optional city).

## 1. Supabase dashboard (project okwvnklmvxutpwoatwiu)

1. **Authentication > URL Configuration**
   - Site URL: `https://zingtok-web-app2-f0ab.vercel.app`
   - Redirect URLs: add `https://zingtok-web-app2-f0ab.vercel.app/**` and `http://localhost:8080/**`
2. **Authentication > Providers > Email**
   - Keep Email enabled. Turn OFF "Confirm email" so the code signs the user in straight away.
3. **Authentication > Email Templates > Magic Link** (and "Confirm signup" if shown)
   - The body must contain `{{ .Token }}`, or the user gets a link and no code.
4. **Authentication > Providers > Google**: enable, then paste the Client ID and Client Secret from Google Cloud (step 2).
5. **Authentication > Providers > Phone**: enable and connect an SMS provider (for example Twilio). Phone codes do not work without this, and the SMS provider charges per message.
6. **Authentication > Providers > Anonymous**: enable, for guest mode.
7. Rate limits: the built-in email sender allows only a few emails per hour. For real use, set custom SMTP under **Project Settings > Authentication > SMTP** (for example Resend, after verifying a domain).

## 2. Google Cloud Console (for "Continue with Google")

1. Open https://console.cloud.google.com, create or choose a project.
2. **APIs & Services > OAuth consent screen**: user type External, app name ZingTok, support email. Add yourself as a test user while the app is in testing.
3. **APIs & Services > Credentials > Create credentials > OAuth client ID > Web application**
   - Authorized JavaScript origins: `https://zingtok-web-app2-f0ab.vercel.app`
   - Authorized redirect URIs: `https://okwvnklmvxutpwoatwiu.supabase.co/auth/v1/callback`
4. Copy the Client ID and Client Secret into Supabase (step 1.4).

## 3. Database

Run `backend/supabase/migration-profile-name-city.sql` (already applied to the project).

## Notes
- "Continue with Google" is a redirect to Google, then back to ZingTok. It cannot open in-app without a redirect.
- The "please wait N seconds" message comes from Supabase's email cooldown. The Send button now counts down, so the user waits instead of getting an error.
