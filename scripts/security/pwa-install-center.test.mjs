import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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
  assert.match(page, /Android/i);
  assert.match(page, /iPhone\|iPad\|iPod/i);
  assert.match(page, /Macintosh\|Mac OS X/i);
  assert.match(page, /Windows/i);
  assert.match(page, /Add to Home Screen/);
  assert.match(page, /Open in Safari/);
  assert.match(page, /api\/pwa\/android\?download=1/);
});
