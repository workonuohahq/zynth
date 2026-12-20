# ZYNTH native application foundation

This directory is the single source of truth for the Android and iOS Capacitor wrapper. It is intentionally separate from the Next.js dependency tree so native tooling does not change the production web build or its Node.js engine.

## Current implementation status

- Capacitor 8.7.0 is pinned exactly for the CLI, core runtime and both platform adapters.
- Android and iOS native projects are generated reproducibly in CI from this configuration.
- The first CI artifacts are validation builds (Android debug APK and iOS Simulator app), not public releases.
- The app is currently configured to load only the verified production origin, `https://zynth.devs.surf`.
- The PWA remains the supported fallback and is not removed or replaced by this native foundation.

## Why the first builds are validation builds

A signed Android release needs a protected Android signing keystore. A public iOS release needs Apple Developer Program membership, an App Store Connect app record, signing certificates/profiles and App Store Connect API credentials. These credentials must be created/owned by ZYNTH's publisher and stored as protected GitHub Actions secrets; they must never be committed to this repository or entered into the app UI.

The initial iOS artifact is simulator-only and cannot be installed on a physical iPhone. A signed IPA and TestFlight distribution are a separate release gate.

## Build locally

From this directory:

```sh
npm install
npx cap add android
npx cap add ios
npx cap sync
```

Android requires Android Studio/SDK and a supported JDK. iOS requires macOS and Xcode. Capacitor 8 supports Node 22, iOS 15+, and Android API 24+.

## Release architecture and safety gates

1. Build from a reviewed commit on `main`; do not compile on a visitor's phone.
2. Run Android and iOS build validation before any release.
3. Add native capabilities deliberately (native push, secure platform authentication, app lifecycle/deep links and native share) and test them against the existing ZYNTH session, role and API authorization model.
4. Do not ship a thin website wrapper to the App Store. The iOS submission must demonstrate meaningful native value and satisfy Apple's review requirements.
5. Sign Android with a ZYNTH-owned keystore and retain encrypted offline backups. Never rotate or replace the release key casually: existing installations must receive compatible signed updates.
6. Sign and distribute iOS through App Store Connect/TestFlight. Apple controls installation and store approval; ZYNTH cannot silently install an iOS app from Safari.
7. Keep the existing PWA and its service worker available as a fallback throughout rollout.

## Planned signing secrets

Android release pipeline:
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

Apple release pipeline:
- `APPLE_CERTIFICATE_BASE64`
- `APPLE_CERTIFICATE_PASSWORD`
- `APPLE_PROVISIONING_PROFILE_BASE64`
- `APPLE_TEAM_ID`
- `APP_STORE_CONNECT_ISSUER_ID`
- `APP_STORE_CONNECT_KEY_ID`
- `APP_STORE_CONNECT_PRIVATE_KEY`

Do not create placeholder values for these secrets. A release workflow must fail closed if a required secret is missing.
