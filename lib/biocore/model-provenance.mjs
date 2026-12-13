/**
 * Conservative provenance gate for ZYNTH-owned BioCore model artifacts.
 * This validates metadata and artifact integrity; it does not certify accuracy,
 * legal compliance, or security. Those require separate human review.
 */

import { createHash } from "node:crypto";

const ALLOWED_LICENSES = new Set([
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "CC0-1.0",
  "Unlicense",
  "ZYNTH-OWNED"
]);

const TASKS = new Set(["face_detection", "face_embedding", "face_recognition", "face_liveness"]);

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function validSha256(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
}

function rightsAreSufficient(rights) {
  return rights && rights.commercialUse === true
    && rights.modification === true
    && rights.redistribution === true
    && rights.intendedUse === "ZYNTH_PRODUCTION";
}

function licenseIsAllowed(license, evidence) {
  if (!ALLOWED_LICENSES.has(license)) return false;
  if (license === "ZYNTH-OWNED") return nonEmpty(evidence);
  return true;
}

export function validateBioCoreModelManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { eligible: false, errors: ["manifest must be an object"] };
  }

  for (const field of ["id", "version", "architecture", "sourceUrl", "sourceRevision", "modelCardUrl"]) {
    if (!nonEmpty(manifest[field])) errors.push(`missing ${field}`);
  }
  if (!TASKS.has(manifest.task)) errors.push("unsupported or missing task");
  if (!validSha256(manifest.artifactSha256)) errors.push("artifactSha256 must be a 64-character SHA-256 digest");

  if (!licenseIsAllowed(manifest.codeLicense, manifest.codeOwnershipEvidence)) {
    errors.push("code licence is not on the approved permissive/owned allowlist");
  }
  if (!licenseIsAllowed(manifest.weightsLicense, manifest.weightsOwnershipEvidence)) {
    errors.push("weights licence is not on the approved permissive/owned allowlist");
  }
  if (!rightsAreSufficient(manifest.codeRights)) errors.push("code rights do not explicitly permit intended ZYNTH production use");
  if (!rightsAreSufficient(manifest.weightsRights)) errors.push("weights rights do not explicitly permit intended ZYNTH production use");

  if (!Array.isArray(manifest.datasets) || manifest.datasets.length === 0) {
    errors.push("at least one documented dataset record is required");
  } else {
    manifest.datasets.forEach((dataset, index) => {
      const prefix = `datasets[${index}]`;
      if (!dataset || typeof dataset !== "object") {
        errors.push(`${prefix} must be an object`);
        return;
      }
      for (const field of ["id", "version", "sourceUrl", "sourceRevision", "purpose", "lawfulBasisEvidence"]) {
        if (!nonEmpty(dataset[field])) errors.push(`${prefix} missing ${field}`);
      }
      if (!licenseIsAllowed(dataset.license, dataset.ownershipEvidence)) {
        errors.push(`${prefix} licence is not on the approved permissive/owned allowlist`);
      }
      if (!rightsAreSufficient(dataset.rights)) {
        errors.push(`${prefix} rights do not explicitly permit intended ZYNTH production use`);
      }
    });
  }

  if (manifest.inferenceProvider !== "ZYNTH_SELF_HOSTED") {
    errors.push("inferenceProvider must be ZYNTH_SELF_HOSTED");
  }
  if (!nonEmpty(manifest.evaluationReportUrl)) errors.push("missing evaluationReportUrl");
  if (!nonEmpty(manifest.reviewer)) errors.push("missing reviewer");

  return { eligible: errors.length === 0, errors };
}

export function verifyBioCoreArtifactSha256(bytes, expectedSha256) {
  if (!(bytes instanceof Uint8Array) || !validSha256(expectedSha256)) return false;
  const actual = createHash("sha256").update(bytes).digest("hex");
  return actual === expectedSha256.toLowerCase();
}
