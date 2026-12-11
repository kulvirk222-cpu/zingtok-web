# Sign-in setup

Free sign-in methods only (no SMS, no email codes, no guest mode):
- Continue with Google
- Email and password (create account, then log in)

Sign-up collects: name (becomes the public handle), email, password, gender (male / female / other), and an 18+ confirmation.
Gender and the 18+ confirmation are saved on the profile (`profiles.gender`, `profiles.is_18_plus`).

## Supabase settings (project okwvnklmvxutpwoatwiu)
1. Authentication > URL Configuration: Site URL = `https://zingtok-web-app2-f0ab.vercel.app`; Redirect URLs = `https://zingtok-web-app2-f0ab.vercel.app/**` and `http://localhost:8080/**`.
2. Authentication > Providers > Email: enabled, and "Confirm email" OFF (so a new account opens straight away). Done by the user.
3. Authentication > Providers > Google: enabled, with Client ID and Client Secret from Google Cloud.
4. Phone and Anonymous providers are not used. Leave them off.

## Google Cloud Console
1. OAuth consent screen: External, app name ZingTok, support email.
2. Credentials > OAuth client ID > Web application:
   - Authorized JavaScript origin: `https://zingtok-web-app2-f0ab.vercel.app`
   - Authorized redirect URI: `https://okwvnklmvxutpwoatwiu.supabase.co/auth/v1/callback`
3. Copy the Client ID and Secret into Supabase (step 3 above).

## Notes
- Log in uses email, not username. A username login would need a lookup that exposes emails, so it is not offered.
- Gender and the age confirmation are stored for the app's own use; disclose them in the privacy policy and in the Play Store data safety form.
