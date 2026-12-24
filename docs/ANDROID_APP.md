# Legends Hangout for Android

The Android app is a Capacitor shell around the live website, https://legend200711.github.io/LegendLink-Frontend/.

- **Same accounts and data.** It uses the same Firebase project, sign-in, uploads and features as the website.
- **Updates itself.** Every website deploy shows up in the app the next time it opens. A new APK is needed only when the Android shell itself changes (icon, permissions, plugins).
- **Offline screen.** With no connection, the app shows a branded "You're offline" screen with a Try again button (`android-shell/offline.html`).
- **Native extras.** Camera and microphone permissions are asked the first time they're used. In the Filters Studio, Save writes to `Documents/Legends Hangout`, and the Device share button opens Android's share sheet (`src/lib/native.ts`). The hardware Back button goes back inside the app.

## Getting the app

The **Android app** workflow (`.github/workflows/android-app.yml`) builds the APK.

- **On `main`** it publishes a GitHub Release. The newest APK is always at:
  https://github.com/legend200711/LegendLink-Frontend/releases/latest/download/LegendsHangout.apk
- **Installing:** open that link on the Android phone or tablet, open the downloaded file, and allow installing from the browser if Android asks.
- **Building again:** run the workflow by hand from the Actions tab ("Run workflow"), or change anything under `android/`, `android-shell/` or `capacitor.config.ts`.

## Signing (for installing updates over the top)

Android only installs an update over the old app if both are signed with the same key. The keystore is never committed.

- **With a saved key:** add these two repository secrets (Settings → Secrets and variables → Actions):
  - `ANDROID_KEYSTORE_BASE64`: the keystore file, base64-encoded. Its key alias must be `legends`.
  - `ANDROID_KEYSTORE_PASSWORD`: its password, used for both the store and the key.
- **Without them:** each build signs with a new one-off key. The first install works normally, but installing a later APK means uninstalling the old one first (you then sign in again; nothing in your account is lost).
- **Making a key**, for example in Google Cloud Shell:

```bash
keytool -genkeypair -keystore legends.jks -alias legends -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Legends Hangout"
base64 -w0 legends.jks   # paste this into ANDROID_KEYSTORE_BASE64
```

Keep `legends.jks` and its password somewhere safe. Google Play also needs a fixed key.

## Files

| Path | What |
|---|---|
| `capacitor.config.ts` | app id `io.github.legend200711.legendshangout`, name, the site URL, the offline page, system bars |
| `android/` | the native project: manifest with permissions, icons, splash, signing from the environment |
| `android-shell/` | the offline screen bundled into the app |
| `src/lib/native.ts` | saving and sharing files inside the app |

Local build: `npx cap sync android && cd android && ./gradlew assembleRelease` (Node 24+, JDK 21, Android SDK).
