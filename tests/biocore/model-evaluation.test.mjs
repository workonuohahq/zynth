import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { validateBioCoreEvaluationReport, assertBioCoreEvaluationReleaseEligible } from "../../lib/biocore/model-evaluation.mjs";
const hash = value => createHash("sha256").update(value).digest("hex");
const modelManifest = { task: "face_embedding", artifactSha256: hash("synthetic model") };
const datasetManifestSha256 = hash("synthetic dataset manifest");
const releaseCriteria = {
  version: "synthetic-test-policy-v1", approvalEvidence: "synthetic fixture only; not production policy", approved: true,
  minimumSubgroupSamples: 10, minimumTestSubjects: 30, minimumTestSamples: 100,
  maximumRates: { falseAcceptRate: 0.01, falseRejectRate: 0.05, equalErrorRate: 0.03 }
};
const metric = (value, sampleCount = 100) => ({ value, ci95: { lower: value * 0.8, upper: Math.min(1, value * 1.2 + 0.0001) }, sampleCount });
function report() {
  const metrics = { falseAcceptRate: metric(0.001), falseRejectRate: metric(0.02), equalErrorRate: metric(0.01) };
  const testDigest = hash("synthetic subject keys");
  return {
    task: "face_embedding", modelArtifactSha256: modelManifest.artifactSha256, datasetManifestSha256,
    evaluationCodeRevision: "immutable-synthetic-test-revision", evaluationProtocolVersion: "synthetic-test-protocol-v1",
    confidenceIntervalMethod: "synthetic-test-only",
    testSet: { identityDisjoint: true, lockedBeforeEvaluation: true, participantKeysSha256: testDigest, subjectCount: 100, sampleCount: 500 },
    partitionDigests: { train: hash("train keys"), validation: hash("validation keys"), test: testDigest },
    metrics,
    subgroupResults: [
      { groupType: "device_class", group: "synthetic-mid-range", sampleCount: 50, metrics: structuredClone(metrics) },
      { groupType: "lighting", group: "synthetic-low-light", sampleCount: 50, metrics: structuredClone(metrics) }
    ],
    independentApproval: { status: "approved", reviewer: "synthetic test reviewer", approvedAt: "2026-01-01T00:00:00.000Z", evidenceReference: "synthetic-only" }
  };
}
test("accepts a structurally complete synthetic evaluation fixture", () => {
  assert.equal(validateBioCoreEvaluationReport(report(), { modelManifest, datasetManifestSha256, releaseCriteria }).eligible, true);
});
test("rejects a test set that is not identity-disjoint or was not locked", () => {
  const value = report(); value.testSet.identityDisjoint = false; value.testSet.lockedBeforeEvaluation = false;
  const result = validateBioCoreEvaluationReport(value, { modelManifest, datasetManifestSha256, releaseCriteria });
  assert.equal(result.eligible, false); assert.ok(result.errors.some(error => error.includes("identity-disjoint")));
});
test("rejects overlapping or mismatched train, validation and test identity digests", () => {
  const value = report(); value.partitionDigests.validation = value.partitionDigests.train;
  const result = validateBioCoreEvaluationReport(value, { modelManifest, datasetManifestSha256, releaseCriteria });
  assert.ok(result.errors.some(error => error.includes("digests must be distinct")));
});
test("rejects mismatched model or dataset digests", () => {
  const value = report(); value.modelArtifactSha256 = hash("different model");
  const result = validateBioCoreEvaluationReport(value, { modelManifest, datasetManifestSha256: hash("different dataset"), releaseCriteria });
  assert.ok(result.errors.some(error => error.includes("artifact digest"))); assert.ok(result.errors.some(error => error.includes("dataset digest")));
});
test("uses upper confidence bounds, not only point estimates, for release limits", () => {
  const value = report(); value.metrics.falseAcceptRate = { value: 0.005, ci95: { lower: 0.001, upper: 0.02 }, sampleCount: 1000 };
  const result = validateBioCoreEvaluationReport(value, { modelManifest, datasetManifestSha256, releaseCriteria });
  assert.ok(result.errors.some(error => error.includes("falseAcceptRate upper 95%")));
});
test("requires every attack- and task-specific metric", () => {
  const padManifest = { task: "face_liveness", artifactSha256: hash("pad model") };
  const value = report(); value.task = "face_liveness"; value.modelArtifactSha256 = padManifest.artifactSha256;
  const criteria = { ...releaseCriteria, maximumRates: { bonaFideFalseRejectRate: 0.05, printAttackApcer: 0.01, displayReplayApcer: 0.01, maskAttackApcer: 0.01, injectionAttackApcer: 0.01 } };
  const result = validateBioCoreEvaluationReport(value, { modelManifest: padManifest, datasetManifestSha256, releaseCriteria: criteria });
  assert.ok(result.errors.some(error => error.includes("printAttackApcer"))); assert.ok(result.errors.some(error => error.includes("displayReplayApcer")));
});
test("requires device and lighting subgroup coverage and sufficient sample counts", () => {
  const value = report(); value.subgroupResults = [{ ...value.subgroupResults[0], sampleCount: 2 }];
  const result = validateBioCoreEvaluationReport(value, { modelManifest, datasetManifestSha256, releaseCriteria });
  assert.ok(result.errors.some(error => error.includes("sample count is below"))); assert.ok(result.errors.some(error => error.includes("lighting coverage")));
});
test("requires independent approval and refuses invalid release assertions", () => {
  const value = report(); value.independentApproval = { status: "pending" };
  assert.throws(() => assertBioCoreEvaluationReleaseEligible(value, { modelManifest, datasetManifestSha256, releaseCriteria }), error => error.code === "EVALUATION_NOT_APPROVED");
});
test("requires independently approved criteria and adequate locked test sample sizes", () => {
  const value = report(); value.testSet.subjectCount = 2;
  const result = validateBioCoreEvaluationReport(value, { modelManifest, datasetManifestSha256, releaseCriteria: { ...releaseCriteria, approved: false } });
  assert.ok(result.errors.some(error => error.includes("independently approved")));
});
