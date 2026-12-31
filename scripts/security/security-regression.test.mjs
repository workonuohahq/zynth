import test from "node:test";
import assert from "node:assert/strict";
import { constantTimeEqual } from "../../lib/security-utils.ts";
import { isAllowedPushEndpoint } from "../../lib/push-endpoint.ts";

test("constantTimeEqual accepts only exact non-empty secrets",()=>{
  assert.equal(constantTimeEqual("secret-value","secret-value"),true);
  assert.equal(constantTimeEqual("secret-value","secret-value-2"),false);
  assert.equal(constantTimeEqual("",""),false);
  assert.equal(constantTimeEqual(undefined,"secret-value"),false);
  assert.equal(constantTimeEqual("secret-value",null),false);
});
test("push endpoint allowlist accepts supported providers",()=>{
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/token"),true);
  assert.equal(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/token"),true);
  assert.equal(isAllowedPushEndpoint("https://web.push.apple.com/QWERTY"),true);
  assert.equal(isAllowedPushEndpoint("https://wns2-example.notify.windows.com/w/"),true);
});
test("push endpoint allowlist rejects SSRF and lookalike destinations",()=>{
  assert.equal(isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/token"),false);
  assert.equal(isAllowedPushEndpoint("https://127.0.0.1/admin"),false);
  assert.equal(isAllowedPushEndpoint("https://169.254.169.254/latest/meta-data"),false);
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com.attacker.example/send"),false);
  assert.equal(isAllowedPushEndpoint("https://user@fcm.googleapis.com/fcm/send/token"),false);
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com:8443/fcm/send/token"),false);
  assert.equal(isAllowedPushEndpoint("not-a-url"),false);
});

import { createHmac } from "node:crypto";
import { normalizeNowStatus, sortObject, verifyNowPaymentsSignature } from "../../lib/nowpayments-security.ts";

test("NOWPayments signatures use recursively sorted JSON and SHA-512 HMAC",()=>{
  const secret="test-only-zynth-ipn-secret";
  const payload={z:1,nested:{z:2,a:1},a:"value"};
  const signature=createHmac("sha512",secret).update(JSON.stringify(sortObject(payload))).digest("hex");
  assert.equal(verifyNowPaymentsSignature(payload,signature,secret),true);
  assert.equal(verifyNowPaymentsSignature(payload,signature.toUpperCase(),secret),true);
  assert.equal(verifyNowPaymentsSignature({...payload,a:"tampered"},signature,secret),false);
  assert.equal(verifyNowPaymentsSignature(payload,signature,"wrong-secret"),false);
  assert.equal(verifyNowPaymentsSignature(payload,"not-a-signature",secret),false);
  assert.equal(verifyNowPaymentsSignature(payload,"",secret),false);
});

test("NOWPayments status normalization rejects unknown provider states",()=>{
  for(const status of ["waiting","confirming","confirmed","finished","failed","expired","refunded","partially_paid","sending"]){
    assert.equal(normalizeNowStatus(status),status);
  }
  assert.equal(normalizeNowStatus("unexpected-provider-state"),"unknown");
  assert.equal(normalizeNowStatus(""),"unknown");
  assert.equal(normalizeNowStatus(" FINISHED "),"finished");
});

test("NOWPayments object sorting preserves array order while sorting nested keys",()=>{
  assert.deepEqual(sortObject({z:1,a:{y:2,x:1},items:[{z:1,a:2},{b:1,a:2}]}),{
    a:{x:1,y:2},items:[{a:2,z:1},{a:2,b:1}],z:1
  });
});


import { readFileSync } from "node:fs";

const readProjectFile = (relativePath) =>
  readFileSync(new URL(relativePath, import.meta.url), "utf8");

test("Investor role is derived from an active ZPA-qualified investment", () => {
  const migration = readProjectFile("../../supabase/migrations/20261218222406_zynth_investor_qualification_role_enforcement.sql");
  assert.match(migration, /i\.status\s*=\s*'active'/);
  assert.match(migration, /i\.principal\s*>=\s*coalesce\(s\.minimum_qualifying_investment/);
  assert.match(migration, /qualification_period_days/);
  assert.match(migration, /ev\.event_type\s*=\s*'redeemed'/);
  assert.match(migration, /ev\.created_at\s*<\s*coalesce\(i\.invested_at,\s*i\.created_at\)/);
  assert.match(migration, /INVESTOR_ROLE_IS_AUTOMATIC_ONLY/);
  assert.match(migration, /INVESTOR_NOT_QUALIFIED/);
  assert.match(migration, /zynth-investor-role-sync/);
});

test("Referral entry points require qualified Investor access and exclude ZPA accounts", () => {
  const dashboard = readProjectFile("../../app/dashboard/page.tsx");
  const page = readProjectFile("../../app/dashboard/referrals/page.tsx");
  const api = readProjectFile("../../app/api/referral/route.ts");
  assert.match(dashboard, /roles\.includes\("investor"\) && !isZpa/);
  assert.match(dashboard, /canUsePersonalReferrals&&<Link href="\/dashboard\/referrals"/);
  assert.match(page, /zynth_get_my_roles/);
  assert.match(page, /!roles\.includes\("investor"\) \|\| roles\.includes\("zpa"\)/);
  assert.match(api, /zynth_get_my_roles/);
  assert.match(api, /roleKeys\.includes\("zpa"\)/);
  assert.match(api, /status:\s*403/);
});

test("Investor admin directory has one Manage action and no KYC-pending label", () => {
  const directory = readProjectFile("../../components/admin-users.tsx");
  const adminApi = readProjectFile("../../app/api/admin/users/route.ts");
  assert.match(directory, /Manage/);
  assert.match(directory, /investor-table-head/);
  assert.doesNotMatch(directory, /KYC pending|KYC verified|kyc_verified/);
  assert.match(adminApi, /roles:rolesByUser\[x\.id\]\|\|\[\]/);
  assert.doesNotMatch(adminApi, /x\.role===\s*"user"\s*\?\s*"investor"/);
});

test("Investor role cannot be manually toggled in the admin role editor", () => {
  const detail = readProjectFile("../../components/admin-user-detail.tsx");
  assert.match(detail, /const automatic=r\.key===\"investor\"/);
  assert.match(detail, /disabled=\{automatic\}/);
  assert.match(detail, /key===\"investor\"\).*?cannot be changed manually/s);
});


test("Member directory is restricted to standard non-investor accounts", () => {
  const migration = readProjectFile("../../supabase/migrations/20261218224434_zynth_admin_member_directory.sql");
  const api = readProjectFile("../../app/api/admin/users/route.ts");
  const directory = readProjectFile("../../components/admin-users.tsx");
  assert.match(migration, /auth\.uid\(\) is null/);
  assert.match(migration, /zynth_has_role\(auth\.uid\(\), 'admin'\)/);
  assert.match(migration, /u\.role::text = 'user'/);
  assert.match(migration, /not private\.zynth_has_qualified_investment\(u\.id\)/);
  assert.match(migration, /r\.key in \('admin', 'trader', 'zpa', 'lead_zpa'\)/);
  assert.match(api, /segment==="members"\?"admin_members_list":"admin_users_list"/);
  assert.match(directory, /segment === "members"/);
  assert.match(directory, /"Member"/);
  assert.match(directory, /Manage/);
});

test("Admin ZPA intelligence forwards the installed-app credential to protected reporting", () => {
  const insights = readProjectFile("../../components/zpa-insights-panel.tsx");
  const proxy = readProjectFile("../../proxy.ts");
  assert.match(insights, /import \{pwaFetch\} from ["']@\/lib\/pwa\/client["']/);
  assert.match(insights, /pwaFetch\(\`\/api\/zpa\/insights/);
  assert.match(proxy, /validatePwaCredential\(supabase,user\.id,request\.headers\.get\(PWA_TOKEN_HEADER\)\)/);
});

test("Ordinary user accounts are clearly identified as Members without creating elevated access", () => {
  const detail = readProjectFile("../../components/admin-user-detail.tsx");
  assert.match(detail, /p\.role==="user"\?"Member account"/);
  assert.match(detail, /Member — default account type/);
  assert.match(detail, /no additional platform roles/);
});
