import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("ZPA link captures first-touch attribution in a durable HttpOnly cookie", () => {
  const proxy = read("../../proxy.ts");
  assert.match(proxy, /\/join\/zpa\/:path\*/);
  assert.match(proxy, /zynth_zpa_referral/);
  assert.match(proxy, /httpOnly:\s*true/);
  assert.match(proxy, /sameSite:\s*"lax"/);
  assert.match(proxy, /maxAge:\s*60\s*\*\s*60\s*\*\s*24\s*\*\s*30/);
  assert.match(proxy, /!request\.cookies\.get\("zynth_zpa_referral"\)/);
});

test("Registration forwards the captured ZPA code to the authoritative registration service", () => {
  const route = read("../../app/api/register/route.ts");
  assert.match(route, /request\.cookies\.get\("zynth_zpa_referral"\)/);
  assert.match(route, /action:\s*"register",\s*zpaCode/);
});

test("Authenticated attribution retries use the captured cookie and clear it only after success", () => {
  const route = read("../../app/api/zpa/claim/route.ts");
  assert.match(route, /req\.cookies\.get\("zynth_zpa_referral"\)/);
  assert.match(route, /if\s*\(!code\)\s*return .*skipped:\s*true/s);
  assert.match(route, /response\.cookies\.set\("zynth_zpa_referral"/);
  assert.match(route, /if\s*\(error\)\s*\{/);
});

test("Login always invokes the idempotent server-side ZPA retry", () => {
  const form = read("../../components/login-form.tsx");
  assert.match(form, /const r = await fetch\("\/api\/zpa\/claim"/);
  assert.match(form, /await applyZpaAttribution\(data\.user\)/);
});

test("The Auth metadata trigger remains server-authoritative for ZPA attribution", () => {
  const migration = read("../../supabase/migrations/20261002090000_zpa_server_authoritative_auth_lifecycle.sql");
  assert.match(migration, /raw_user_meta_data\s*->>\s*'zynth_zpa_code'/);
  assert.match(migration, /zynth_process_zpa_auth_confirmation/);
});
