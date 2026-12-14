/**
 * Release gate for BioCore model evaluation reports.
 * It validates evidence and independently approved criteria; it does not
 * train models, calculate metrics, or certify that submitted measurements
 * are truthful.
 */
const TASKS = new Set(["face_detection", "face_embedding", "face_liveness"]);
const RATE_KEYS = Object.freeze({
  face_detection: ["missRate", "falseDetectionRate"],
  face_embedding: ["falseAcceptRate", "falseRejectRate", "equalErrorRate"],
  face_liveness: ["bonaFideFalseRejectRate", "printAttackApcer", "displayReplayApcer", "maskAttackApcer", "injectionAttackApcer"]
});
const HASH = /^[a-f0-9]{64}$/i;
const GROUP_TYPES = new Set(["device_class", "lighting"]);
export class BioCoreEvaluationError extends Error {
  constructor(code, message) { super(message); this.name = "BioCoreEvaluationError"; this.code = code; }
}
const nonEmpty = value => typeof value === "string" && value.trim().length > 0;
const validRate = value => Number.isFinite(value) && value >= 0 && value <= 1;
function metricError(metric, key, errors, prefix) {
  if (!metric || typeof metric !== "object" || !validRate(metric.value)
    || !metric.ci95 || !validRate(metric.ci95.lower) || !validRate(metric.ci95.upper)
    || metric.ci95.lower > metric.value || metric.value > metric.ci95.upper
    || !Number.isSafeInteger(metric.sampleCount) || metric.sampleCount <= 0) {
    errors.push(prefix + key + " must include a valid rate, 95% confidence interval and positive sample count");
    return;
  }
}
function checkMetrics(metrics, keys, limits, errors, prefix) {
  for (const key of keys) {
    const metric = metrics?.[key];
    metricError(metric, key, errors, prefix);
    if (!metric || !validRate(metric.ci95?.upper)) continue;
    const limit = limits?.[key];
    if (!validRate(limit)) errors.push(prefix + "release criteria missing a valid maximum for " + key);
    else if (metric.ci95.upper > limit) errors.push(prefix + key + " upper 95% confidence bound exceeds the approved release limit");
  }
}
export function validateBioCoreEvaluationReport(report, { modelManifest, datasetManifestSha256, releaseCriteria } = {}) {
  const errors = [];
  if (!report || typeof report !== "object" || Array.isArray(report)) return { eligible: false, errors: ["evaluation report must be an object"] };
  if (!modelManifest || !TASKS.has(modelManifest.task)) errors.push("approved model manifest and supported task are required");
  if (report.task !== modelManifest?.task) errors.push("evaluation task does not match model manifest task");
  if (!HASH.test(report.modelArtifactSha256 || "") || report.modelArtifactSha256 !== modelManifest?.artifactSha256) errors.push("evaluation artifact digest does not match the pinned model artifact");
  if (!HASH.test(report.datasetManifestSha256 || "") || report.datasetManifestSha256 !== datasetManifestSha256) errors.push("evaluation dataset digest does not match the approved dataset manifest");
  if (!nonEmpty(report.evaluationCodeRevision) || !nonEmpty(report.evaluationProtocolVersion) || !nonEmpty(report.confidenceIntervalMethod)) errors.push("immutable evaluation code revision, protocol version and confidence-interval method are required");
  const testSet = report.testSet;
  if (!testSet || testSet.identityDisjoint !== true || testSet.lockedBeforeEvaluation !== true
    || !HASH.test(testSet.participantKeysSha256 || "") || !Number.isSafeInteger(testSet.subjectCount) || testSet.subjectCount <= 0
    || !Number.isSafeInteger(testSet.sampleCount) || testSet.sampleCount <= 0) {
    errors.push("test set must be identity-disjoint, locked before evaluation and identified by a digest with positive subject/sample counts");
  }
  const partitions = report.partitionDigests;
  if (!partitions || !HASH.test(partitions.train || "") || !HASH.test(partitions.validation || "") || !HASH.test(partitions.test || "")
    || new Set([partitions.train, partitions.validation, partitions.test]).size !== 3
    || partitions.test !== testSet?.participantKeysSha256) {
    errors.push("train, validation and test participant-key digests must be distinct and test digest must match the locked test set");
  }
  if (!releaseCriteria || !nonEmpty(releaseCriteria.version) || !nonEmpty(releaseCriteria.approvalEvidence)
    || !releaseCriteria.approved || !Number.isSafeInteger(releaseCriteria.minimumSubgroupSamples) || releaseCriteria.minimumSubgroupSamples <= 0
    || !Number.isSafeInteger(releaseCriteria.minimumTestSubjects) || releaseCriteria.minimumTestSubjects <= 0
    || !Number.isSafeInteger(releaseCriteria.minimumTestSamples) || releaseCriteria.minimumTestSamples <= 0) {
    errors.push("independently approved, versioned release criteria and minimum test/subgroup sample sizes are required");
  } else if (testSet && (testSet.subjectCount < releaseCriteria.minimumTestSubjects || testSet.sampleCount < releaseCriteria.minimumTestSamples)) {
    errors.push("locked test set does not meet approved minimum subject and sample counts");
  }
  const task = modelManifest?.task;
  const keys = RATE_KEYS[task] || [];
  checkMetrics(report.metrics, keys, releaseCriteria?.maximumRates, errors, "metrics.");
  if (!Array.isArray(report.subgroupResults) || report.subgroupResults.length === 0) {
    errors.push("device-class and lighting subgroup evaluation results are required");
  } else {
    const seen = new Set();
    for (const [index, group] of report.subgroupResults.entries()) {
      const prefix = "subgroupResults[" + index + "].";
      if (!group || !GROUP_TYPES.has(group.groupType) || !nonEmpty(group.group) || !Number.isSafeInteger(group.sampleCount) || group.sampleCount <= 0) {
        errors.push(prefix + "requires a supported group type, label and positive sample count");
        continue;
      }
      const key = group.groupType + ":" + group.group;
      if (seen.has(key)) errors.push(prefix + "duplicates a subgroup");
      seen.add(key);
      if (group.sampleCount < (releaseCriteria?.minimumSubgroupSamples || Number.MAX_SAFE_INTEGER)) errors.push(prefix + "sample count is below the approved minimum");
      checkMetrics(group.metrics, keys, releaseCriteria?.maximumRates, errors, prefix + "metrics.");
    }
    for (const groupType of GROUP_TYPES) {
      if (!report.subgroupResults.some(group => group?.groupType === groupType)) errors.push("subgroup evaluation is missing " + groupType + " coverage");
    }
  }
  const approval = report.independentApproval;
  if (!approval || approval.status !== "approved" || !nonEmpty(approval.reviewer)
    || !nonEmpty(approval.approvedAt) || !nonEmpty(approval.evidenceReference)) {
    errors.push("independent evaluator approval with reviewer, date and evidence reference is required");
  }
  return { eligible: errors.length === 0, errors };
}
export function assertBioCoreEvaluationReleaseEligible(report, options) {
  const result = validateBioCoreEvaluationReport(report, options);
  if (!result.eligible) throw new BioCoreEvaluationError("EVALUATION_NOT_APPROVED", result.errors.join("; "));
  return Object.freeze({ eligible: true, task: report.task, modelArtifactSha256: report.modelArtifactSha256, datasetManifestSha256: report.datasetManifestSha256 });
}
