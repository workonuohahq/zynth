import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=(path)=>readFile(new URL(path,import.meta.url),"utf8");

test("mutating routes authenticate before fail-closed response",async()=>{
 for(const route of ["../../app/api/biocore/enroll/route.ts","../../app/api/biocore/challenge/route.ts","../../app/api/biocore/verify/route.ts"]){
  const source=await read(route);const auth=source.indexOf("getBioCoreAuthResult(request)");const disabled=source.indexOf("bioCoreDisabledResponse()");
  assert.ok(auth>=0,route+" must authenticate");assert.ok(disabled>auth,route+" must fail closed after auth");
  assert.match(source,/runtime = "nodejs"/);assert.doesNotMatch(source,/request\.json\(|formData\(|arrayBuffer\(/);
 }
});
test("status endpoint is authenticated and non-cacheable",async()=>{
 const source=await read("../../app/api/biocore/status/route.ts");
 assert.ok(source.indexOf("getBioCoreAuthResult(request)")<source.indexOf("getBioCoreStatus()"));
 assert.match(source,/Cache-Control.*no-store/);
});
test("schema is isolated, RLS protected and grants no application access",async()=>{
 const sql=(await read("../../supabase/migrations/20261213161956_zynth_biocore_private_schema.sql")).toLowerCase();
 assert.match(sql,/create schema if not exists biocore/);
 for(const table of ["enrollments","challenges","security_events"])assert.match(sql,new RegExp("alter table biocore\\."+table+" enable row level security"));
 assert.match(sql,/revoke all on schema biocore from public, anon, authenticated, service_role/);
 assert.match(sql,/revoke all on all tables in schema biocore from public, anon, authenticated, service_role/);
 assert.doesNotMatch(sql,/grant .* to (anon|authenticated|service_role)/);
 assert.doesNotMatch(sql,/create table if not exists public\./);
 assert.doesNotMatch(sql,/create policy/);
 assert.doesNotMatch(sql,/raw_image|raw_video|selfie_url|image_url|video_url/);
});

test("BioCore functions are pinned to the Supabase EU region",async()=>{
 const config=JSON.parse(await read("../../vercel.json"));
 for(const route of ["status","enroll","challenge","verify"])assert.deepEqual(config.functions["app/api/biocore/"+route+"/route.ts"].regions,["dub1"]);
});

test("route boundary validates the existing PWA credential itself",async()=>{
 const source=await read("../../lib/biocore/server.ts");
 assert.match(source,/PWA_TOKEN_HEADER/);
 assert.match(source,/validatePwaCredential\(supabase, data\.user\.id, pwaToken\)/);
 assert.match(source,/kind:"forbidden"/);
});

test("Next.js 16 runtime config and proxy entrypoint are consolidated",async()=>{
 const config=await read("../../next.config.mjs");
 const proxy=await read("../../proxy.ts");
 assert.match(config,/poweredByHeader:\s*false/);
 assert.match(config,/reactStrictMode:\s*true/);
 assert.match(proxy,/export async function proxy\(/);
 assert.doesNotMatch(proxy,/export async function middleware\(/);
});
test("Next.js 16, React 19 and Node.js runtime versions are pinned",async()=>{
 const pkg=JSON.parse(await read("../../package.json"));
 assert.equal(pkg.dependencies.next,"16.5.1");
 assert.equal(pkg.dependencies.react,"19.3.1");
 assert.equal(pkg.dependencies["react-dom"],"19.3.1");
 assert.match(pkg.engines.node,/>=22/);
});
test("dynamic API route handlers await Next.js 16 params",async()=>{
 for(const route of [
  "../../app/api/account/statements/[id]/pdf/route.ts",
  "../../app/api/admin/kyc/[id]/route.ts",
  "../../app/api/admin/users/[id]/route.ts",
  "../../app/api/admin/withdrawals/[id]/route.ts",
  "../../app/api/deposits/[id]/route.ts",
  "../../app/api/payments/nowpayments/[id]/route.ts",
  "../../app/api/strategies/[id]/intelligence/route.ts",
  "../../app/api/withdrawals/[id]/route.ts"
 ]){
  const source=await read(route);
  assert.match(source,/params:\s*Promise</,route);
  assert.match(source,/await params/,route);
 }
});
