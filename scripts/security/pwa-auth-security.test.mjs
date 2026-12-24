import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("PWA API authentication uses verified Supabase Bearer tokens and never a service-role key", () => {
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

test("Installed-app requests do not bypass account status, role checks or the existing PWA device credential", () => {
  const proxy = read("../../proxy.ts");
  assert.match(proxy, /isAccountGatedApi\(path\)/);
  assert.match(proxy, /zynth_get_my_roles/);
  assert.match(proxy, /validatePwaCredential/);
  assert.match(proxy, /if\(!valid\)return denied\("PWA_REQUIRED"/);
  assert.match(proxy, /"\/api\/security\/session"/);
});

test("Human Check uses a persisted random client identifier while browser cookies remain supported", () => {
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

test("Installed-device activation fails closed when security-device registration fails", () => {
  const activation = read("../../app/api/pwa/activate/route.ts");
  assert.match(activation, /x-zynth-native-platform/);
  assert.match(activation, /nativePlatform && \(!deviceId \|\| !sessionId\)/);
  assert.match(activation, /revoked_at: new Date\(\)\.toISOString\(\)/);
  assert.match(activation, /DEVICE_REGISTRATION_FAILED/);
  assert.match(activation, /SESSION_REGISTRATION_FAILED/);
  assert.match(activation, /PWA_ACTIVATION_FAILURE/);
  assert.match(activation, /CREDENTIAL_CREATE_FAILED/);
  const boot = read("../../app/pwa-boot/page.tsx");
  assert.match(boot, /response\.status/);
  assert.match(boot, /data\?\.error \|\| fallback/);
});

test("Trader role preserves the standard dashboard and keeps Trader as an additional workspace", () => {
  const proxy = read("../../proxy.ts");
  assert.match(proxy, /function isDashboardPage\(path:string\)\{return isPath\(path,"\\/dashboard"\);\}/);
  assert.match(proxy, /if\(isDashboardPage\(path\)\)\{/);
  const dashboardGate = proxy.split("if(isDashboardPage(path)){")[1]?.split("if(protectedApi){")[0] || "";
  assert.match(dashboardGate, /if\(!isInvestor&&isAdmin\).*\/admin/);
  assert.doesNotMatch(dashboardGate, /\/trader/);
  assert.match(proxy, /if\(isTraderPage\(path\)\)\{if\(!isTrader\)return NextResponse\.redirect\(new URL\("\/dashboard",request\.url\)\);return response;\}/);
});
