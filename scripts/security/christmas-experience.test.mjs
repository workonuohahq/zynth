import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Christmas experience is mounted globally and remains off by default", () => {
  const layout = read("../../app/layout.tsx");
  const experience = read("../../components/zynth-christmas-experience.tsx");
  const styles = read("../../app/zynth-christmas.css");
  assert.match(layout, /<ZynthChristmasExperience\s*\/>/);
  assert.match(experience, /enabled:false/);
  assert.match(experience, /setInterval\([^]*?30000\)/);
  assert.match(styles, /prefers-reduced-motion/);
});

test("Christmas settings are publicly readable and writable only by active admins", () => {
  const route = read("../../app/api/christmas/route.ts");
  const migration = read("../../supabase/migrations/20261225110000_zynth_christmas_experience.sql");
  assert.match(route, /getAdminContext\(\)/);
  assert.match(route, /Administrator access required/);
  assert.match(route, /FLAGS\.some/);
  assert.match(migration, /revoke all on table public\.zynth_christmas_experience from public, anon, authenticated, service_role/i);
  assert.match(migration, /for select to anon, authenticated using\(true\)/i);
  assert.match(migration, /for update to authenticated/i);
  assert.match(migration, /public\.zynth_has_role\(auth\.uid\(\),'admin'\)/i);
  assert.match(migration, /with check\(/i);
  assert.match(migration, /grant select on table public\.zynth_christmas_experience to anon, authenticated/i);
  assert.match(migration, /grant update on table public\.zynth_christmas_experience to authenticated/i);
  assert.doesNotMatch(migration, /for update to anon/i);
});

test("Admin controls save the global master switch and individual seasonal effects", () => {
  const admin = read("../../components/admin-christmas-experience.tsx");
  const route = read("../../app/api/christmas/route.ts");
  for (const key of ["enabled", "snow_enabled", "sleigh_enabled", "walkby_enabled", "sparkles_enabled", "greeting_enabled", "intensity"]) {
    assert.ok(admin.includes(key), "missing Admin control: " + key);
    assert.ok(route.includes(key), "missing API setting: " + key);
  }
  assert.match(admin, /zynth-christmas-settings-updated/);
});

test("Christmas settings endpoint bypasses the generic PWA-protected API guard for public reads", () => {
  const proxy = read("../../proxy.ts");
  assert.match(proxy, /PUBLIC_API_PREFIXES=\[[^\]]*["']\/api\/christmas["']/);
});
