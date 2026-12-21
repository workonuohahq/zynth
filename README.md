# ZYNTH

ZYNTH is a Next.js web application backed by Supabase and deployed to Vercel. The production web app is the single source of truth for the website, installed PWA and Android app experience.

## App delivery

- **Web:** https://zynth.devs.surf
- **Install center:** https://zynth.devs.surf/install
- **Android:** a signed Trusted Web Activity (TWA) packages the live web app as an APK. The TWA project configuration is in `twa/twa-manifest.json`.
- **iPhone/iPad:** use Safari's **Add to Home Screen** flow. A separate native iOS build is intentionally paused.
- **PWA:** the web manifest, service worker, offline fallback and per-install device credential are maintained in the main Next.js application.

The Android package remains `surf.devs.zynth` and uses the permanent ZYNTH release signing certificate. The public domain association is served from `public/.well-known/assetlinks.json`. Do not replace the signing key or change the package ID for routine releases.

## Android release

Run **Actions → ZYNTH Android Web App APK Release → Run workflow** from `main`. The workflow:

1. Validates the production PWA and its Digital Asset Links association.
2. Builds the TWA wrapper with the pinned Bubblewrap CLI.
3. Signs the APK with the existing permanent ZYNTH key.
4. Verifies the package ID, minimum Android SDK, signature and APK alignment.
5. Publishes the APK and SHA-256 checksum to GitHub Releases.

The public `/install` page and Admin App Release Manager read the latest release automatically. APK updates must keep the same package ID and signing certificate. The Android build uses Android's minimum SDK 24, which includes Android 9 and newer.

The legacy Expo workspace under `mobile/` is retained for possible future native work, but it is not used by the current Android APK release pipeline.

## Engineering checks

```bash
npm ci
npm run test:security
npm run typecheck
npm run build
```

Production changes are merged to `main`; do not use a preview deployment as the final release.
