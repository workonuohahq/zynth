import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  validateBioCoreModelManifest,
  verifyBioCoreArtifactSha256
} from "../../lib/biocore/model-provenance.mjs";

const rights = {
  commercialUse: true,
  modification: true,
  redistribution: true,
  intendedUse: "ZYNTH_PRODUCTION"
};

function validManifest() {
  return {
    id: "zynth-face-embedding-test",
    version: "0.1.0",
    task: "face_embedding",
    architecture: "test-fixture-only",
    sourceUrl: "https://example.invalid/source",
    sourceRevision: "immutable-test-revision",
    modelCardUrl: "https://example.invalid/model-card",
    artifactSha256: "a".repeat(64),
    codeLicense: "MIT",
    weightsLicense: "Apache-2.0",
    codeRights: { ...rights },
    weightsRights: { ...rights },
    datasets: [{
      id: "zynth-owned-consented-fixture",
      version: "1",
      sourceUrl: "https://example.invalid/dataset",
      sourceRevision: "immutable-test-revision",
      purpose: "isolated synthetic contract tests",
      lawfulBasisEvidence: "test-only synthetic fixture; no real people",
      license: "ZYNTH-OWNED",
      ownershipEvidence: "internal synthetic fixture record",
      rights: { ...rights }
    }],
    inferenceProvider: "ZYNTH_SELF_HOSTED",
    evaluationReportUrl: "https://example.invalid/evaluation",
    reviewer: "BioCore provenance test reviewer"
  };
}

test("accepts a complete, explicitly self-hosted provenance manifest", () => {
  assert.deepEqual(validateBioCoreModelManifest(validManifest()), { eligible: true, errors: [] });
});

test("rejects research-only or unknown weight licensing", () => {
  const manifest = validManifest();
  manifest.weightsLicense = "Research-Only";
  const result = validateBioCoreModelManifest(manifest);
  assert.equal(result.eligible, false);
  assert.ok(result.errors.some(error => error.includes("weights licence")));
});

test("rejects missing commercial-use rights even when code is MIT", () => {
  const manifest = validManifest();
  manifest.weightsRights.commercialUse = false;
  const result = validateBioCoreModelManifest(manifest);
  assert.equal(result.eligible, false);
  assert.ok(result.errors.some(error => error.includes("weights rights")));
});

test("rejects externally hosted inference providers", () => {
  const manifest = validManifest();
  manifest.inferenceProvider = "THIRD_PARTY_API";
  const result = validateBioCoreModelManifest(manifest);
  assert.equal(result.eligible, false);
  assert.ok(result.errors.some(error => error.includes("inferenceProvider")));
});

test("rejects datasets without lawful-basis evidence", () => {
  const manifest = validManifest();
  manifest.datasets[0].lawfulBasisEvidence = "";
  const result = validateBioCoreModelManifest(manifest);
  assert.equal(result.eligible, false);
  assert.ok(result.errors.some(error => error.includes("lawfulBasisEvidence")));
});

test("verifies the exact model artifact digest", () => {
  const bytes = new TextEncoder().encode("synthetic model bytes");
  const digest = createHash("sha256").update(bytes).digest("hex");
  assert.equal(verifyBioCoreArtifactSha256(bytes, digest), true);
  assert.equal(verifyBioCoreArtifactSha256(bytes, "0".repeat(64)), false);
  assert.equal(verifyBioCoreArtifactSha256(bytes, "not-a-digest"), false);
});
