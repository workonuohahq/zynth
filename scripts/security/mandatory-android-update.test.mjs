import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Android release workflow embeds its verified APK build in the TWA launch URL", () => {
  const workflow = read("../../.github/workflows/native-release.yml");
  assert.match(workflow, /manifest\\.startUrl = `\\/pwa-boot\\?source=twa&build=\\$\\{process\\.env\\.ANDROID_VERSION_CODE\\}`/);
  assert.match(workflow, /assert\\.equal\\(Number\\(new URL\\(twaManifest\\.startUrl, baseUrl\\)\\.searchParams\\.get\\("build"\\)\\), twaManifest\\.appVersionCode\\)/);
});

test("the boot screen checks Android version before validating or activating credentials", () => {
  const boot = read("../../app/pwa-boot/page.tsx");
  assert.ok(boot.indexOf("/api/pwa/version?platform=android&build=") < boot.indexOf("loadPwaCredential()"));
  assert.match(boot, /if \\(version\\.updateRequired\\)/);
  assert.match(boot, /href="\\/api\\/pwa\\/android\\?download=1&update=1"/);
});

test("admin accounts bypass Android version enforcement in the boot check and protected API proxy", () => {
  const versionRoute = read("../../app/api/pwa/version/route.ts");
  assert.match(versionRoute, /getAdminContext/);
  assert.match(versionRoute, /!adminExempt && installedBuild < minimumBuild/);
  const proxy = read("../../proxy.ts");
  assert.match(proxy, /x-zynth-app-platform"\\) === "android" && rolesVerified && !isAdmin/);
});

test("admin enforcement cannot require a build that has not been published", () => {
  const route = read("../../app/api/admin/pwa/releases/route.ts");
  assert.match(route, /minimum > latestBuild/);
  assert.match(route, /set_mandatory_update/);
});

test("protected Android API calls are rejected below the configured minimum", () => {
  const proxy = read("../../proxy.ts");
  assert.match(proxy, /APP_UPDATE_REQUIRED/);
  assert.match(proxy, /installedBuild < Number\\(controls\\.minimum_supported_version_code/);
});
