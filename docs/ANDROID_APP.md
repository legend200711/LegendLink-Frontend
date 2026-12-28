# The Android app

`android/` is a small native app around the live Legends Hangout web app. It adds what a web app can't do: the phone's own
ringtone, a full-screen incoming call page on the lock screen, Decline without opening the app, and calls that carry on
in the background. Changes to the web app appear in it by themselves; only changes in `android/` need a new install.

GitHub builds it (`.github/workflows/android.yml`) and publishes `LegendsHangout.apk` under **Releases** from `main`.

## Set it up once

Never paste the keys from steps 2 and 3 into a chat, or add them to the repository, which is public.

### 1. Add the app to Firebase

1. Open https://console.firebase.google.com and choose the project **legend2000007**.
2. Go to **Project settings** (the gear) → **General** → **Your apps** → **Add app** → **Android**.
3. Package name: `com.legendshangout.app` (exactly this). Choose **Register app**, then download `google-services.json`.
   Skip the remaining steps.
4. On GitHub open the repository's **Settings → Secrets and variables → Actions → New repository secret**.
   Name: `GOOGLE_SERVICES_JSON`. Value: everything inside that file.

### 2. Add the signing key

On the same GitHub page add the secret `ANDROID_SIGNING`, with everything inside the file `android-signing.txt`.
Keep a private copy of that file: Android only accepts an update signed with the same key.

To make a new one: `keytool -genkeypair -alias legends -keyalg EC -validity 20000 -storetype PKCS12 -keystore k.jks`, then
the value is the password, a colon, and the output of `base64 -w0 k.jks`.

### 3. Let the push Worker wake the app

1. Open https://console.cloud.google.com/iam-admin/serviceaccounts?project=legend2000007 → **Create service account**.
   Name: `android-push`.
2. Give it only the role **Firebase Cloud Messaging API Admin**. It can then send notifications and nothing else.
3. Open the new account → **Keys** → **Add key** → **Create new key** → **JSON**. A file downloads.
4. In Cloudflare open **Workers & Pages → legendshangout-push → Settings → Variables and Secrets → Add**.
   Type: **Secret**. Name: `FCM_SERVICE_ACCOUNT`. Value: everything inside that file. Choose **Deploy**.
5. Delete the downloaded file.

### 4. Install it

1. After the code is on `main` and the secrets are saved, run **Actions → Android app → Run workflow** on `main`.
2. On the phone open the repository's **Releases** page and tap `LegendsHangout.apk`. Allow installing from the browser if asked.
3. Remove the old Legends Hangout web app from the phone, or it will ring too.
4. Sign in, turn notifications on, and allow everything it asks for.

## How it works

- The page talks to the app through `window.LegendsAndroid` (`src/lib/androidApp.ts`, `Bridge.kt`), offered to our own site only.
- The push Worker sends calls and messages through Firebase Cloud Messaging. When a call is answered or finished, it also
  tells the app to stop ringing (`call-over`).
- Answering on a locked phone shows only the call. Chats stay covered, and the phone returns to its lock screen afterwards.
- Declining while the app is closed loads the web app out of sight for a few seconds, because only the signed-in person
  may change the call. If Android stops that early, the caller hears it ring until it counts as missed.
