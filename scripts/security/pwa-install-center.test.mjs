import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { detectDeviceInfo } from "../../lib/pwa/device.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Android app releases are served from GitHub Releases with a temporary legacy fallback", () => {
  const route = read("../../app/api/pwa/android/route.ts");
  const component = read("../../components/admin-pwa.tsx");
  assert.match(route, /api\.github\.com\/repos\/workonuohahq\/zynth\/releases\/latest/);
  assert.match(route, /browser_download_url/);
  assert.match(route, /getLegacyRelease/);
  assert.match(route, /NextResponse\.redirect\(release\.downloadUrl/);
  assert.match(component, /actions\/workflows\/native-release\.yml/);
  assert.match(component, /Open Android release workflow/);
  assert.doesNotMatch(component, /uploadToSignedUrl|type="file"|createSupabaseBrowserClient/);
});

test("Android release workflow verifies and publishes the full signed APK without the old 50 MiB cap", () => {
  const workflow = read("../../.github/workflows/native-release.yml");
  assert.match(workflow, /contents: write/);
  assert.match(workflow, /assembleRelease/);
  assert.match(workflow, /apksigner.*verify/);
  assert.match(workflow, /package: name='surf\.devs\.zynth'/);
  assert.match(workflow, /gh release create/);
  assert.match(workflow, /sha256sum/);
  assert.match(workflow, /universal APK/);
  assert.match(workflow, /2147483648/);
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
