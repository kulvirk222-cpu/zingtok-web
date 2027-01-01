# Building and publishing ZingTok on Google Play

## 0. No Computer? Mobile-only path (Recommended for Owner)

If you only have an Android phone (no laptop/PC), you do **not** need Android Studio:

1. Deploy `zingtok-web` on Vercel (automatic when pushed to GitHub `main`).
2. Fill in your email/name placeholders in `privacy.html` and `delete-account.html` directly on GitHub mobile web, then commit.
3. Open **https://www.pwabuilder.com** in your phone browser and enter your live Vercel URL (`https://zingtok-web-app2-f0ab.vercel.app`).
4. PWABuilder verifies `manifest.json`, `assets/icon.png` (1024×1024), and `sw.js`, then generates a **Play Store `.aab` package** (TWA) directly in the browser!
5. Save the generated signing key safely (Google Drive / private backup — never share it).
6. In **Google Play Console** (mobile browser, desktop mode):
   - Upload the `.aab` to **Internal testing** first.
   - Privacy Policy URL: `https://YOUR_VERCEL_URL/privacy.html`
   - Account Deletion URL: `https://YOUR_VERCEL_URL/delete-account.html`
   - Note: For paid upgrades inside the Android app, connect **Google Play Billing** before charging real money.

---

## Computer / Android Studio path (optional)

You need: Node.js 20+, JDK 17, Android Studio (latest stable), and a Google Play Console developer account.

## 1. Set up Supabase first

Complete `docs/SUPABASE_SETUP.md`. Sign-in and uploads will not work in the Android app until it is done.

## 2. Build the web app and the Android project

```bash
cd zingtok
npm install
npm run build:web          # copies index.html, src/ and shared/ into www/
npx cap add android        # first time only: creates android/
npm run cap:sync           # rebuilds www/ and copies it into android/
```

## 3. Icons and splash

```bash
npm run assets             # generates Android icons and splash from resources/
```

## 4. Google sign-in return link

In `android/app/src/main/res/values/strings.xml`:

```xml
<string name="custom_url_scheme">com.zingtok.app</string>
```

In `android/app/src/main/AndroidManifest.xml`, inside the MainActivity `<activity>`, add if it is missing:

```xml
<intent-filter>
  <action android:name="android.intent.action.VIEW" />
  <category android:name="android.intent.category.DEFAULT" />
  <category android:name="android.intent.category.BROWSABLE" />
  <data android:scheme="@string/custom_url_scheme" />
</intent-filter>
```

Add `com.zingtok.app://callback` to Supabase redirect URLs (see SUPABASE_SETUP.md, step 5).

## 5. Version

In `android/app/build.gradle`: `versionCode 1` (increase for every upload), `versionName "1.0.0"`. Set `targetSdkVersion` in `android/variables.gradle` to the level the Play Console currently requires.

## 6. Signing key (once; keep it safe)

```bash
keytool -genkey -v -keystore zingtok-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias zingtok
```

Store the file and passwords outside the project. Play App Signing lets Google hold the app signing key, which protects you if this one is lost.

## 7. Build the release bundle (.aab)

Android Studio: `npm run cap:open`, then **Build > Generate Signed App Bundle / APK > Android App Bundle**. Choose your keystore and the `release` variant. Output: `android/app/release/app-release.aab`.

Before uploading, install a signed APK on a phone and test: sign in, upload a video, play it, like, comment, report, block, and delete a test account.

## 8. Play Console checklist

1. Create the app (App, Free).
2. **Privacy policy:** host `docs/privacy-policy.md` (fill in the placeholders) and paste its URL.
3. **Data safety form:** account info (email, phone if used, handle), user content (videos, comments), and the providers you enabled. Match it to what the app does.
4. **Account deletion:** the app has Profile > Delete account. Also provide a web link if you have one.
5. **User-generated content:** the app has Report on videos, comments and accounts, and Block. Describe these in the review notes. You must also review reports in a timely way (the moderator dashboard is not built yet; reports are stored in the `reports` table in Supabase).
6. **Content rating** questionnaire.
7. **Target audience:** choose age groups. If under-13s are possible, the Families policy applies and is stricter.
8. **Store listing:** title, descriptions, phone screenshots, 512 x 512 icon, 1024 x 500 feature graphic.
9. Upload `app-release.aab` to **Internal testing** first, then promote to **Production**.

## 9. Before launch

- Supabase: custom SMTP for email codes; production redirect URLs.
- Cloudinary: check plan limits for storage and bandwidth.
- Gateway: deploy `worker/` if you use the extra storage or database engines.
- Security: review the RLS rules and run a short penetration test.
- Account deletion removes Supabase Storage files only. Files on Cloudinary, Cloudflare R2, Backblaze B2, Bunny, ImageKit, Cloudflare Stream, Mux and Appwrite are NOT removed yet. Add that cleanup before launch.
