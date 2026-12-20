import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { detectDeviceInfo } from "../../lib/pwa/device.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Android APK uploads require administrator authorization and use signed direct-to-Storage uploads", () => {
  const route = read("../../app/api/admin/pwa/route.ts");
  const component = read("../../components/admin-pwa.tsx");
  assert.match(route, /export async function GET\(\)[\s\S]*getAdminContext\(\)/);
  assert.match(route, /export async function POST\(request: Request\)[\s\S]*getAdminContext\(\)/);
  assert.match(route, /createSignedUploadUrl\(path/);
  assert.match(component, /uploadToSignedUrl\(prepared\.path, prepared\.token, file/);
  assert.doesNotMatch(route, /request\.formData\(\)|request\.arrayBuffer\(\)/);
});

test("APK publishing enforces the Free-plan file limit and validates the uploaded object", () => {
  const route = read("../../app/api/admin/pwa/route.ts");
  assert.match(route, /MAX_APK_BYTES = 50 \* 1024 \* 1024/);
  assert.match(route, /fileSize > MAX_APK_BYTES/);
  assert.match(route, /uploadedSize !== fileSize/);
  assert.match(route, /uploadedMime !== APK_MIME/);
  assert.match(route, /android\\\/\[0-9a-f-\]\{36\}\\\.apk/);
});

test("APK release metadata is service-role-only and the bucket has no public upload policy", () => {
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
