import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Native API authentication uses verified Supabase Bearer tokens and never a service-role key", () => {
  const requestClient = read("../../lib/supabase/request.ts");
  const serverClient = read("../../lib/supabase/server.ts");
  const proxy = read("../../proxy.ts");

  assert.match(requestClient, /createClient\(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY/);
  assert.match(requestClient, /Authorization:\s*`Bearer \$\{accessToken\}`/);
  assert.match(requestClient, /client\.auth\.getUser\s*=/);
  assert.match(serverClient, /const requestHeaders = await headers\(\)/);
  assert.match(serverClient, /createSupabaseBearerClient\(accessToken\)/);
  assert.match(proxy, /getBearerToken\(request\.headers\)/);
  assert.match(proxy, /createSupabaseBearerClient\(bearerToken\)/);
  assert.match(proxy, /const valid=await validatePwaCredential\(supabase,user\.id,request\.headers\.get\(PWA_TOKEN_HEADER\)\)/);
  assert.match(proxy, /PWA_REQUIRED/);
  assert.match(proxy, /Do not trust User-Agent, query parameters or a client-supplied native flag/);
});

test("Native requests do not bypass account status, role checks or the existing PWA device credential", () => {
  const proxy = read("../../proxy.ts");
  assert.match(proxy, /isAccountGatedApi\(path\)/);
  assert.match(proxy, /zynth_get_my_roles/);
  assert.match(proxy, /validatePwaCredential/);
  assert.match(proxy, /if\(!valid\)return denied\("PWA_REQUIRED"/);
  assert.match(proxy, /"\/api\/security\/session"/);
});

test("Native Human Check uses a persisted random client identifier while browser cookies remain supported", () => {
  const identity = read("../../lib/human-check/client-id.ts");
  const challenge = read("../../app/api/human-check/challenge/route.ts");
  const verify = read("../../app/api/human-check/verify/route.ts");
  const register = read("../../app/api/register/route.ts");

  assert.match(identity, /x-zynth-client-id/);
  assert.match(identity, /zynth_human_check_id/);
  assert.match(identity, /crypto\.randomUUID\(\)/);
  assert.match(challenge, /getHumanCheckClientId\(request\)/);
  assert.match(verify, /getHumanCheckClientId\(request\)/);
  assert.match(register, /getHumanCheckClientId\(request\)/);
});

test("Native device activation fails closed when security-device registration fails", () => {
  const activation = read("../../app/api/pwa/activate/route.ts");
  assert.match(activation, /x-zynth-native-platform/);
  assert.match(activation, /nativePlatform && \(!deviceId \|\| !sessionId\)/);
  assert.match(activation, /revoked_at: new Date\(\)\.toISOString\(\)/);
  assert.match(activation, /Native device and session security registration is unavailable/);
});

test("Native login reuses a valid device credential and exposes an accessible password toggle", () => {
  const login = read("../../mobile/app/login.tsx");
  assert.match(login, /await ensureNativeDevice\(\)/);
  assert.doesNotMatch(login, /await activateNativeDevice\(\)/);
  assert.match(login, /secureTextEntry=\{!showPassword\}/);
  assert.match(login, /accessibilityLabel=\{showPassword \? "Hide password" : "Show password"\}/);
});

test("Native lock gate resolves the unavailable-biometric state without an infinite loader", () => {
  const gate = read("../../mobile/src/components/native-lock-gate.tsx");
  assert.match(gate, /getEnrolledLevelAsync\(\)/);
  assert.match(gate, /SecurityLevel\.NONE/);
  assert.match(gate, /if \(enrolledLevel === LocalAuthentication\.SecurityLevel\.NONE\) \{[\s\S]*?setReady\(true\)/);
  const account = read("../../mobile/app/(tabs)/account.tsx");
  assert.match(account, /getEnrolledLevelAsync\(\)/);
  assert.match(account, /enrolledLevel !== LocalAuthentication\.SecurityLevel\.NONE/);
});

test("Native sign-out revokes the server-side device credential before local deletion", () => {
  const securityRoute = read("../../app/api/security/session/route.ts");
  const api = read("../../mobile/src/lib/api.ts");
  assert.match(securityRoute, /action === "revoke_device"/);
  assert.match(securityRoute, /zynth_security_revoke_device/);
  assert.match(api, /new URL\("\/api\/pwa\/revoke", API_ORIGIN\)/);
  assert.match(api, /"x-zynth-pwa-token": token/);
  assert.ok(api.indexOf('await zynthApi("/api/security/session"') < api.indexOf('new URL("/api/pwa/revoke"'), "security registry must be revoked before the credential required to access it");

  assert.match(api, /await clearNativeDeviceToken\(\)/);
  assert.match(read("../../app/api/pwa/revoke/route.ts"), /revoked_at: new Date\(\)\.toISOString\(\)/);
  assert.match(read("../../proxy.ts"), /"\/api\/security\/session"/);
});

test("Native Supabase sessions use encrypted platform storage and both API credentials", () => {
  const storage = read("../../mobile/src/lib/secure-storage.ts");
  const supabase = read("../../mobile/src/lib/supabase.ts");
  const api = read("../../mobile/src/lib/api.ts");
  assert.match(storage, /expo-secure-store/);
  assert.match(storage, /CHUNK_LENGTH = 420/);
  assert.match(supabase, /storage: secureStorage/);
  assert.match(api, /headers\.set\("authorization", `Bearer \$\{accessToken\}`\)/);
  assert.match(api, /x-zynth-pwa-token/);
  assert.match(api, /credentials: "omit"/);
  assert.doesNotMatch(read("../../mobile/app.json"), /server\.url/);
});
