import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { detectDeviceInfo } from "../../lib/pwa/device.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Android app releases are served from GitHub Releases with a temporary legacy fallback", () => {
  const route = read("../../app/api/pwa/android/route.ts");
  const component = read("../../components/admin-pwa.tsx");
  const releases = read("../../lib/pwa/github-releases.ts");
  assert.match(releases, /api\.github\.com\/repos\/workonuohahq\/zynth/);
  assert.match(releases, /releases\?per_page=100/);
  assert.match(releases, /cache: "no-store"/);
  assert.match(releases, /isAndroidRelease: Boolean\(match\)/);
  assert.match(releases, /expectedApkName/);
  assert.match(releases, /versionCode: parsed\.buildNumber/);
  assert.match(releases, /browser_download_url/);
  assert.match(route, /getLatestAndroidGithubRelease/);
  assert.match(route, /getLegacyRelease/);
  assert.match(route, /NextResponse\.redirect\(release\.downloadUrl/);
  assert.match(component, /actions\/workflows\/native-release\.yml/);
  assert.match(component, /Build & publish a new Android version/);
  assert.doesNotMatch(component, /uploadToSignedUrl|type="file"|createSupabaseBrowserClient/);
});

test("Android release workflow verifies and publishes the full signed APK without the old 50 MiB cap", () => {
  const workflow = read("../../.github/workflows/native-release.yml");
  assert.match(workflow, /contents: write/);
  assert.match(workflow, /bubblewrap build/);
  assert.match(workflow, /apksigner.*verify/);
  assert.match(workflow, /package: name='surf\.devs\.zynth'/);
  assert.match(workflow, /gh release create/);
  assert.match(workflow, /sha256sum/);
  assert.match(workflow, /Trusted Web Activity/);
  assert.match(workflow, /2147483648/);
  assert.match(workflow, /Production PWA manifest and Android domain association checks passed/);
  assert.match(workflow, /sha256_cert_fingerprints/);
  assert.doesNotMatch(workflow, /bubblewrap validate|pagespeedonline/i);
  assert.doesNotMatch(workflow, /platform-tools/);
  assert.doesNotMatch(workflow, /50 \* 1024 \* 1024|52428800/);
});

test("Legacy APK release metadata remains service-role-only during the hosting transition", () => {
  const migration = read("../../supabase/migrations/20261220170000_zynth_pwa_android_release.sql");
  assert.match(migration, /create table if not exists public\.zynth_pwa_releases/);
  assert.match(migration, /alter table public\.zynth_pwa_releases enable row level security/);
  assert.match(migration, /revoke all on table public\.zynth_pwa_releases from anon, authenticated/);
  assert.match(migration, /grant all on table public\.zynth_pwa_releases to service_role/);
  assert.match(migration, /file_size_limit/);
  assert.doesNotMatch(migration, /create policy/i);
});

test("The install page detects mobile and desktop families and provides the iPhone Safari fallback", () => {
  const page = read("../../app/install/page.tsx");
  const detector = read("../../lib/pwa/device.ts");
  assert.match(detector, /Android/i);
  assert.match(detector, /iPhone\|iPad\|iPod/i);
  assert.match(detector, /Macintosh\|Mac OS X/i);
  assert.match(detector, /Windows/i);
  assert.match(page, /Add to Home Screen/);
  assert.match(page, /Open in Safari/);
  assert.match(page, /api\/pwa\/android\?download=1/);
});

test("Device detection distinguishes iOS browsers and iPadOS desktop-mode Safari", () => {
  const safari = detectDeviceInfo("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1", "iPhone", 5);
  const chrome = detectDeviceInfo("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/120.0 Mobile/15E148 Safari/604.1", "iPhone", 5);
  const edge = detectDeviceInfo("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 EdgiOS/120.0 Mobile/15E148 Safari/604.1", "iPhone", 5);
  const firefox = detectDeviceInfo("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 FxiOS/120.0 Mobile/15E148 Safari/604.1", "iPhone", 5);
  const ipad = detectDeviceInfo("Mozilla/5.0 (Macintosh; Intel Mac OS X 13_6) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1", "MacIntel", 5);
  assert.deepEqual(safari, { family: "ios", browser: "Safari" });
  assert.deepEqual(chrome, { family: "ios", browser: "Chrome" });
  assert.deepEqual(edge, { family: "ios", browser: "Edge" });
  assert.deepEqual(firefox, { family: "ios", browser: "Firefox" });
  assert.deepEqual(ipad, { family: "ios", browser: "Safari" });
});

test("Device detection distinguishes Android, Mac, Windows and ChromeOS", () => {
  const android = detectDeviceInfo("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36", "Linux armv8l", 5);
  const samsung = detectDeviceInfo("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 SamsungBrowser/25.0 Chrome/121.0 Mobile Safari/537.36", "Linux armv8l", 5);
  const mac = detectDeviceInfo("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15", "MacIntel", 0);
  const windows = detectDeviceInfo("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/121.0 Safari/537.36 Edg/121.0", "Win32", 0);
  const chromeos = detectDeviceInfo("Mozilla/5.0 (X11; CrOS x86_64 15699.0.0) AppleWebKit/537.36 Chrome/120.0 Safari/537.36", "Linux x86_64", 0);
  assert.deepEqual(android, { family: "android", browser: "Chrome" });
  assert.deepEqual(samsung, { family: "android", browser: "Samsung Internet" });
  assert.deepEqual(mac, { family: "mac", browser: "Safari" });
  assert.deepEqual(windows, { family: "windows", browser: "Edge" });
  assert.deepEqual(chromeos, { family: "chromeos", browser: "Chrome" });
});


test("Admin app release manager reads release history without requiring a GitHub write token", () => {
  const route = read("../../app/api/admin/pwa/releases/route.ts");
  const component = read("../../components/admin-pwa.tsx");
  assert.match(route, /getAdminContext/);
  assert.match(route, /set_installation_paused/);
  assert.match(route, /releaseHistoryUnavailable/);
  assert.match(route, /if \(body\.enabled\)/);
  assert.match(route, /minimum < 1/);
  assert.match(component, /minimumSupportedVersionCode\) < 1/);
  assert.match(component, /data\.releaseHistoryUnavailable/);
  assert.match(component, /releaseHistoryUnavailable: true/);
  assert.match(component, /visibilitychange/);
  assert.match(component, /setInterval\(refreshWhenVisible, 60_000\)/);
  assert.match(route, /githubSyncedAt/);
  assert.match(component, /GitHub synced/);
  assert.match(component, /data\.forceUpdateEnabled && !current/);
  assert.doesNotMatch(route, /delete_release|GITHUB_RELEASE_TOKEN|Authorization: `Bearer/);
  assert.match(component, /Previous app versions/);
  assert.match(component, /Pause installations/);
  assert.match(component, /Resume installations/);
  assert.doesNotMatch(component, /type="file"|uploadToSignedUrl|createSupabaseBrowserClient/);
});

test("Android installation controls are publicly readable but writable only by administrators", () => {
  const migration = read("../../supabase/migrations/20261221110000_zynth_app_release_controls.sql");
  assert.match(migration, /enable row level security/);
  assert.match(migration, /for select to anon, authenticated/);
  assert.match(migration, /for insert to authenticated/);
  assert.match(migration, /for update to authenticated/);
  assert.match(migration, /zynth_has_role\(auth\.uid\(\), 'admin'\)/);
  assert.match(migration, /account_status = 'active'/);
  assert.doesNotMatch(migration, /grant .*update .* to anon/i);
});

test("Install page respects installation pause but allows mandatory updates through", () => {
  const page = read("../../app/install/page.tsx");
  const route = read("../../app/api/pwa/android/route.ts");
  assert.match(page, /installationPaused/);
  assert.match(page, /updateMode/);
  assert.match(page, /download=1&update=1/);
  assert.match(route, /installationPaused && !isMandatoryUpdate/);
});

test("Android distribution is a signed Trusted Web Activity using the existing ZYNTH identity", () => {
  const manifest = JSON.parse(read("../../twa/twa-manifest.json"));
  const assetLinks = JSON.parse(read("../../public/.well-known/assetlinks.json"));
  assert.equal(manifest.packageId, "surf.devs.zynth");
  assert.equal(manifest.host, "zynth.devs.surf");
  assert.equal(manifest.startUrl, "/pwa-boot?source=twa");
  assert.equal(manifest.minSdkVersion, 24);
  assert.equal(manifest.enableNotifications, true);
  assert.equal(assetLinks[0].target.package_name, manifest.packageId);
  assert.deepEqual(assetLinks[0].target.sha256_cert_fingerprints, [manifest.fingerprints[0].value]);
});

test("PWA launch reuses a valid credential instead of creating a new one on every launch", () => {
  const boot = read("../../app/pwa-boot/page.tsx");
  assert.match(boot, /loadPwaCredential/);
  assert.match(boot, /pwaFetch\("\/api\/pwa\/validate"/);
  assert.match(boot, /clearPwaCredential/);
});

test("TWA launch detection is tied to the ZYNTH Android package and survives the boot redirect", () => {
  const client = read("../../lib/pwa/client.ts");
  assert.match(client, /android-app:\/\/surf\.devs\.zynth/);
  assert.match(client, /sessionStorage/);
  assert.doesNotMatch(client, /document\.referrer\.startsWith\("android-app:\/\/"\)/);
});

test("The PWA service worker is registered globally for offline fallback and notifications", () => {
  const layout = read("../../app/layout.tsx");
  const serviceWorker = read("../../components/pwa-service-worker.tsx");
  assert.match(layout, /PwaServiceWorker/);
  assert.match(serviceWorker, /navigator\.serviceWorker/);
  assert.match(serviceWorker, /register\("\/sw\.js"/);
});

test("iPhone home-screen installs have a generated PNG touch icon", () => {
  const layout = read("../../app/layout.tsx");
  const icon = read("../../app/apple-icon.tsx");
  assert.match(layout, /apple: "\/apple-icon"/);
  assert.match(icon, /contentType = "image\/png"/);
  assert.match(icon, /ImageResponse/);
});
