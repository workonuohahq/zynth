import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("consent writes are blocked by a server-side release gate", async () => {
  const policy = await read("../../lib/biocore/policy.mjs");
  const route = await read("../../app/api/biocore/consent/route.ts");

  assert.match(policy, /export const BIOCORE_CONSENT_FLOW_ENABLED = false/);
  assert.match(policy, /consentFlowEnabled:\s*BIOCORE_CONSENT_FLOW_ENABLED/);
  assert.match(route, /import \{ BIOCORE_CONSENT_FLOW_ENABLED \} from "@\/lib\/biocore\/policy\.mjs"/);

  const gate = route.indexOf("if (!getBioCoreStatus().consentFlowEnabled)");
  const databaseClient = route.indexOf("createSupabaseAdminClient()", route.indexOf("export async function POST"));
  assert.ok(gate >= 0, "POST must enforce the server-side consent gate");
  assert.ok(databaseClient > gate, "the gate must run before any consent database operation");
  assert.match(route, /BIOCORE_CONSENT_UNAVAILABLE/);
});

test("biometric capture, enrolment, inference and verification remain disabled", async () => {
  const policy = await read("../../lib/biocore/policy.mjs");
  assert.match(policy, /BIOCORE_ENABLED = false/);
  assert.match(policy, /BIOCORE_INFERENCE_ENABLED = false/);
});
