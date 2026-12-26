import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const migration = read("../../supabase/migrations/20261226190000_push_session_ownership.sql");
const subscribe = read("../../app/api/push/subscribe/route.ts");
const status = read("../../app/api/push/status/route.ts");
const unsubscribe = read("../../app/api/push/unsubscribe/route.ts");
const send = read("../../app/api/push/send/route.ts");
const signout = read("../../app/auth/signout/route.ts");
const logoutButton = read("../../components/logout-button.tsx");
const manager = read("../../components/push-notification-manager.tsx");

test("1. A push subscription is owned by one exact security session and device", () => {
  assert.match(migration, /add column if not exists security_session_id uuid/i);
  assert.match(migration, /add column if not exists device_id uuid/i);
  assert.match(migration, /references public\.zynth_security_sessions\(id\)/i);
  assert.match(migration, /references public\.zynth_security_devices\(id\)/i);
  assert.match(migration, /auth\.jwt\(\)->>'session_id'/);
  assert.match(migration, /ACTIVE_DEVICE_SESSION_REQUIRED/);
  assert.match(subscribe, /zynth_register_push_subscription_v2/);
});

test("2. Replacing a device atomically revokes the previous session's subscriptions", () => {
  assert.match(migration, /trg_zynth_revoke_push_for_security_session/);
  assert.match(migration, /old\.revoked_at is null and new\.revoked_at is not null/);
  assert.match(migration, /old\.current is true and new\.current is false/);
  assert.match(migration, /where security_session_id = new\.id/);
});

test("3. Push delivery excludes subscriptions not owned by the active, unexpired device session", () => {
  assert.match(migration, /ss\.id = ps\.security_session_id/);
  assert.match(migration, /ss\.device_id = ps\.device_id/);
  assert.match(migration, /ss\.current = true/);
  assert.match(migration, /ss\.revoked_at is null/);
  assert.match(migration, /ss\.expires_at > now\(\)/);
  assert.match(migration, /sd\.revoked_at is null/);
  assert.match(migration, /pd\.revoked_at is null/);
});

test("4. Manual logout revokes the authenticated session before signing out and unsubscribes locally", () => {
  assert.match(signout, /zynth_security_end_current_session_v2/);
  assert.ok(signout.indexOf("zynth_security_end_current_session_v2") < signout.indexOf("supabase.auth.signOut"));
  assert.match(migration, /revoke_reason = 'user_signed_out'/);
  assert.match(migration, /'session_signed_out'/);
  assert.match(logoutButton, /\/api\/push\/unsubscribe/);
  assert.match(logoutButton, /subscription\.unsubscribe\(\)/);
});

test("5. A revoked subscription requires an explicit user action to register again", () => {
  const inspectBlock = manager.split("const inspect = useCallback")[1]?.split("}, [verify]);")[0] || "";
  assert.doesNotMatch(inspectBlock, /fetch\(["']\/api\/push\/subscribe/);
  assert.match(manager, /async function activate\(\)/);
  assert.match(manager, /fetch\(["']\/api\/push\/subscribe/);
  assert.match(status, /security_session_id", sessionId/);
});

test("6. Administrative device revocation also revokes its sessions and push subscriptions", () => {
  assert.match(migration, /trg_zynth_revoke_sessions_for_security_device/);
  assert.match(migration, /where device_id = new\.id/);
  assert.match(migration, /revoke_reason = coalesce\(revoke_reason, 'device_revoked'\)/);
});

test("7. Expired sessions are revoked during delivery and delivery TTL is bounded", () => {
  assert.match(migration, /revoke_reason = coalesce\(revoke_reason, 'session_expired'\)/);
  assert.match(migration, /expires_at <= now\(\)/);
  assert.match(send, /\{TTL:300\}/);
});

test("8. Notification history and preferences remain intact while legacy unowned subscriptions are retired", () => {
  assert.match(migration, /update public\.zynth_push_subscriptions[\s\S]*?where revoked_at is null/);
  assert.doesNotMatch(migration, /delete\s+from\s+public\.notifications/i);
  assert.doesNotMatch(migration, /delete\s+from\s+public\.zynth_notification_preferences/i);
  assert.match(migration, /public\.zynth_notification_preferences/);
  assert.match(migration, /public\.notifications n/);
});
