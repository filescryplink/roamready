# RoamReady Android — Direct Call (test)

Native Kotlin app: the RoamReady user talks **directly** (no AI) using their
purchased Twilio number. Inbound calls to that number ring this app like a
normal phone (full-screen incoming UI, ringtone, vibration); outbound calls
show the purchased number as caller ID.

- Package: `cv.roamready.app` · minSdk 26 · targetSdk 34
- Twilio Voice Android SDK 6.11.1 + Firebase Cloud Messaging (FCM push)
- Backend: roamready.cv Worker + api.roamready.cv proxy (separate repo)

## Backend contract

- Login: Custom Tab → `https://roamready.cv/auth/android/start?state=<random>`
  → deep link `cv.roamready.app://auth?token=<session>&state=<same>`
  (session TTL 2h; re-login when expired).
- `GET https://roamready.cv/api/direct-call/token` (Bearer session) →
  `{ok, token, identity, callerNumber, numbers, directAppNumbers, pushConfigured, creditsPerMinute}`
- `POST https://roamready.cv/api/direct-call/settings` `{phoneNumber, directApp}`
- Outgoing: Twilio `Voice.connect` with params `To=<E164>`, optional
  `callerNumber`; backend TwiML App dials PSTN with the purchased caller ID.
- Incoming: number must have **Direct app ON** (toggle in app or dashboard);
  backend dials `<Client>identity</Client>`, 25s ring, missed → voicemail.
  No ConversationRelay/AI in this flow.
- Provisional metering: inbound 5 credits/min, outbound 10 credits/min.

## Firebase / push

Project `roamready-51dfa`, Android app `cv.roamready.app`, FCM API V1.
Place `google-services.json` at `app/google-services.json` (the Gradle plugin
applies only when the file exists; without it the app builds and rings in
foreground only). The Firebase **service-account JSON is a secret**: never
commit it — it is used once server-side to create the Twilio FCM Push
Credential, then deleted locally.

`google-services.json` may be committed **only** because this repo
(`filescryplink/RoamReady-Android`) is private; it is gitignored by default —
remove that `.gitignore` line deliberately if you want it in the private repo.

## Build

Requirements: JDK 17, Android SDK platform 34 + build-tools 34.

```bash
export JAVA_HOME=/path/to/jdk17
export ANDROID_HOME=/path/to/android-sdk
./gradlew assembleDebug --no-daemon
# APK: app/build/outputs/apk/debug/app-debug.apk
```

## Test on phone

1. Install the debug APK (allow install from unknown sources).
2. Open app → **Đăng nhập Google** (same account that owns the number).
3. Allow microphone + notifications; allow full-screen notifications if asked.
4. Turn **Direct app ON** for your test number, tap **Làm mới**.
5. Call that number from another phone → app should ring full-screen.
6. Dial out: enter `+14155550123` style number → **Gọi**.

## Notes

- Debug build only (unsigned release needs a keystore — never commit it).
- Manual packaging warning (0.2.0 crash, fixed in 0.2.1): if the APK is
  assembled by hand (aapt2/kotlinc/d8/apksigner) instead of Gradle, the dex
  set MUST include the library R classes (androidx.appcompat.R$*,
  androidx.core.R$*, com.google.android.gms.*.R$*, … from
  `compile_and_runtime_not_namespaced_r_class_jar/.../R.jar`, excluding the
  app's own `cv.roamready.app.R*`). Omitting them crashes on launch with
  NoClassDefFoundError even though the APK installs and verifies.
- If the app is force-stopped by Android, push ringing will not work until
  the app is opened again (Android platform rule).
- Some OEM battery savers delay FCM; set battery usage to Unrestricted.

Note: binary files (launcher PNG, gradle-wrapper.jar) are not in this snapshot; the app uses a vector launcher icon, and `gradle wrapper --gradle-version 8.9` regenerates the wrapper jar.
