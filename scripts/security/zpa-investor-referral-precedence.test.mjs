import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("ZPA role takes precedence over the qualified Investor referral button", () => {
  const dashboard = read("../../app/dashboard/page.tsx");
  assert.match(dashboard, /const isZpa = roles\.includes\("zpa"\)/);
  assert.match(dashboard, /roles\.includes\("investor"\) && !isZpa/);
  assert.match(dashboard, /canUsePersonalReferrals&&<Link href="\/dashboard\/referrals"/);
  assert.match(dashboard, /roles\.includes\("zpa"\)&&<Link href="\/dashboard\/zpa"/);
});

test("ZPA users cannot open the personal referral page directly", () => {
  const page = read("../../app/dashboard/referrals/page.tsx");
  assert.match(page, /zynth_get_my_roles/);
  assert.match(page, /roles\.includes\("investor"\) \|\| roles\.includes\("zpa"\)/);
  assert.match(page, /redirect\("\/dashboard"\)/);
});

test("Referral dashboard API denies personal referral data to ZPA users", () => {
  const route = read("../../app/api/referral/route.ts");
  assert.match(route, /zynth_get_my_roles/);
  assert.match(route, /roleKeys\.includes\("zpa"\)/);
  assert.match(route, /Personal investor referrals are not available/);
});

test("Incoming referral-code claims remain available to authenticated users", () => {
  const route = read("../../app/api/referral/route.ts");
  assert.match(route, /export async function POST/);
  assert.match(route, /zynth_claim_referral/);
  const postHandler = route.slice(route.indexOf("export async function POST"));\n  assert.doesNotMatch(postHandler, /roleKeys\\.includes\\("zpa"\\)/);\n});
