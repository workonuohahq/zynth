/**
 * Manifest-pinned ONNX Runtime loader for ZYNTH's private Node.js runtime.
 * No remote model downloads and no client-controlled file paths are permitted.
 */
import { readFile } from "node:fs/promises";
import { resolve, basename } from "node:path";
import { validateBioCoreModelManifest, verifyBioCoreArtifactSha256 } from "./model-provenance.mjs";
export class BioCoreRuntimeError extends Error {
  constructor(code, message) { super(message); this.name = "BioCoreRuntimeError"; this.code = code; }
}
const REQUIRED_TASKS = ["face_detection", "face_embedding", "face_liveness"];
export async function loadBioCoreOnnxModels({ registry, modelDirectory, runtimeModule }) {
  if (!registry || registry.releaseEligible !== true || !Array.isArray(registry.models)) throw new BioCoreRuntimeError("MODEL_REGISTRY_CLOSED", "The BioCore model registry is not approved for inference.");
  if (typeof modelDirectory !== "string" || !modelDirectory.trim()) throw new BioCoreRuntimeError("MODEL_DIRECTORY_MISSING", "A private model directory is required.");
  const approved = new Map();
  for (const model of registry.models) {
    const validation = validateBioCoreModelManifest(model);
    if (!validation.eligible) throw new BioCoreRuntimeError("MODEL_PROVENANCE_REJECTED", "A model failed provenance validation.");
    if (approved.has(model.task)) throw new BioCoreRuntimeError("MODEL_TASK_DUPLICATE", "Multiple models registered for task " + model.task + ".");
    if (!model.artifactFile || basename(model.artifactFile) !== model.artifactFile) throw new BioCoreRuntimeError("MODEL_PATH_REJECTED", "Model artifact path must be a single pinned filename.");
    approved.set(model.task, model);
  }
  for (const task of REQUIRED_TASKS) if (!approved.has(task)) throw new BioCoreRuntimeError("MODEL_TASK_MISSING", "No approved model is registered for " + task + ".");
  let ort = runtimeModule;
  if (!ort) {
    try { const packageName = "onnxruntime-node"; ort = await import(packageName); }
    catch { throw new BioCoreRuntimeError("ONNX_RUNTIME_MISSING", "The self-hosted ONNX Runtime Node.js package is not installed."); }
  }
  if (!ort?.InferenceSession?.create) throw new BioCoreRuntimeError("ONNX_RUNTIME_INVALID", "The installed ONNX Runtime binding is invalid.");
  const root = resolve(modelDirectory);
  const sessions = new Map();
  for (const [task, model] of approved) {
    const artifactPath = resolve(root, model.artifactFile);
    if (!artifactPath.startsWith(root + "/")) throw new BioCoreRuntimeError("MODEL_PATH_REJECTED", "Model artifact escaped the private model directory.");
    const bytes = await readFile(artifactPath);
    if (!verifyBioCoreArtifactSha256(bytes, model.artifactSha256)) throw new BioCoreRuntimeError("MODEL_HASH_MISMATCH", "Model artifact integrity check failed for " + task + ".");
    const session = await ort.InferenceSession.create(bytes, { executionProviders: ["cpu"] });
    sessions.set(task, session);
  }
  return sessions;
}
