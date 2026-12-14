/**
 * Strict adapters between approved ONNX sessions and BioCore's face engine.
 * Model-specific preprocessing and output decoding must be supplied by
 * reviewed, version-pinned code. No fake model behavior or guessed tensor
 * layouts are included here.
 */
export class BioCoreInferenceAdapterError extends Error {
  constructor(code, message) { super(message); this.name = "BioCoreInferenceAdapterError"; this.code = code; }
}
const TASKS = Object.freeze(["face_detection", "face_embedding", "face_liveness"]);
const MAX_TENSOR_ELEMENTS = 4_194_304;
const MAX_TENSOR_BYTES = 32 * 1024 * 1024;
const TENSOR_DATA_TYPES = Object.freeze({
  float32: Float32Array, float64: Float64Array, uint8: Uint8Array, int8: Int8Array,
  uint16: Uint16Array, int16: Int16Array, int32: Int32Array, int64: BigInt64Array, bool: Uint8Array
});
function requireTaskFunction(group, task, label) {
  const fn = group?.[task];
  if (typeof fn !== "function") throw new BioCoreInferenceAdapterError("ADAPTER_MISSING", label + " adapter is not configured for " + task + ".");
  return fn;
}
function validateFeeds(feeds, task, session) {
  if (!feeds || typeof feeds !== "object" || Array.isArray(feeds)) throw new BioCoreInferenceAdapterError("INPUT_INVALID", "Preprocessor returned invalid ONNX inputs for " + task + ".");
  const entries = Object.entries(feeds);
  let totalBytes = 0;
  const inputNames = session.inputNames;
  if (!Array.isArray(inputNames) || inputNames.length === 0 || entries.length !== inputNames.length || inputNames.some(name => !Object.prototype.hasOwnProperty.call(feeds, name))) {
    throw new BioCoreInferenceAdapterError("INPUT_INVALID", "ONNX input names do not match the approved model signature.");
  }
  if (entries.length > 8) throw new BioCoreInferenceAdapterError("INPUT_INVALID", "ONNX input tensor count is outside supported bounds.");
  for (const [name, tensor] of entries) {
    const ExpectedData = tensor && TENSOR_DATA_TYPES[tensor.type];
    if (!name || !tensor || typeof tensor !== "object" || !ExpectedData || !(tensor.data instanceof ExpectedData)
      || !Array.isArray(tensor.dims) || tensor.dims.length === 0 || tensor.dims.length > 6
      || tensor.dims.some(dimension => !Number.isInteger(dimension) || dimension <= 0 || dimension > MAX_TENSOR_ELEMENTS)) {
      throw new BioCoreInferenceAdapterError("INPUT_INVALID", "ONNX inputs must contain correctly typed named tensors with bounded positive dimensions.");
    }
    const elements = tensor.dims.reduce((product, dimension) => product * dimension, 1);
    if (!Number.isSafeInteger(elements) || elements > MAX_TENSOR_ELEMENTS || elements !== tensor.data.length) {
      throw new BioCoreInferenceAdapterError("INPUT_INVALID", "ONNX tensor dimensions do not match its bounded data buffer.");
    }
    totalBytes += tensor.data.byteLength;
    if (totalBytes > MAX_TENSOR_BYTES) throw new BioCoreInferenceAdapterError("INPUT_INVALID", "ONNX input tensors exceed the memory limit.");
  }
  return feeds;
}
function validateDetections(value, minimumConfidence) {
  if (!Array.isArray(value) || value.length > 32) throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "Face detector decoder must return a bounded array.");
  for (const face of value) {
    if (!face || !Number.isFinite(face.confidence) || face.confidence < minimumConfidence || face.confidence > 1
      || !Array.isArray(face.landmarks) || face.landmarks.length !== 5
      || face.landmarks.some(point => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
      throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "Face detector output failed calibrated confidence or landmark validation.");
    }
  }
  return value;
}
function validateEmbedding(value) {
  if (!(value instanceof Float32Array) || value.length < 64 || value.length > 4096) throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "Face embedding must be a Float32Array of 64–4096 values.");
  let normSquared = 0;
  for (const item of value) {
    if (!Number.isFinite(item)) throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "Face embedding contains non-finite values.");
    normSquared += item * item;
  }
  const norm = Math.sqrt(normSquared);
  if (norm < 0.98 || norm > 1.02) throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "Face embedding is not unit-normalized.");
  return value;
}
function validateLiveness(value, minimumConfidence) {
  if (!value || typeof value.live !== "boolean" || !Number.isFinite(value.confidence) || value.confidence < 0 || value.confidence > 1) {
    throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "PAD decoder returned an invalid liveness result.");
  }
  return Object.freeze({ live: value.live === true && value.confidence >= minimumConfidence, confidence: value.confidence });
}
export function createBioCoreOnnxInferenceAdapters({ sessions, preprocessors, decoders, minimumDetectionConfidence, minimumLivenessConfidence, confidenceEvidence }) {
  const sessionFor = task => sessions instanceof Map ? sessions.get(task) : sessions?.[task];
  if (!Number.isFinite(minimumDetectionConfidence) || minimumDetectionConfidence <= 0 || minimumDetectionConfidence > 1
    || !Number.isFinite(minimumLivenessConfidence) || minimumLivenessConfidence <= 0 || minimumLivenessConfidence > 1
    || typeof confidenceEvidence !== "string" || !confidenceEvidence.trim()) {
    throw new BioCoreInferenceAdapterError("CONFIDENCE_NOT_CALIBRATED", "Evidence-backed detector and PAD confidence thresholds are required.");
  }
  for (const task of TASKS) {
    if (typeof sessionFor(task)?.run !== "function" || !Array.isArray(sessionFor(task)?.inputNames) || sessionFor(task).inputNames.length === 0) {
      throw new BioCoreInferenceAdapterError("SESSION_MISSING", "An approved ONNX session with a declared input signature is required for " + task + ".");
    }
    requireTaskFunction(preprocessors, task, "Preprocessor");
    requireTaskFunction(decoders, task, "Output decoder");
  }
  async function execute(task, input) {
    let feeds;
    try { feeds = validateFeeds(await preprocessors[task](input), task, sessionFor(task)); }
    catch (error) {
      if (error instanceof BioCoreInferenceAdapterError) throw error;
      throw new BioCoreInferenceAdapterError("PREPROCESS_FAILED", "The " + task + " input could not be prepared.");
    }
    let outputs;
    try { outputs = await sessionFor(task).run(feeds); }
    catch { throw new BioCoreInferenceAdapterError("INFERENCE_FAILED", "The " + task + " model failed during inference."); }
    if (!outputs || typeof outputs !== "object" || Array.isArray(outputs)) throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "ONNX Runtime returned invalid outputs for " + task + ".");
    try { return await decoders[task](outputs, input); }
    catch { throw new BioCoreInferenceAdapterError("OUTPUT_DECODE_FAILED", "The " + task + " model output could not be decoded."); }
  }
  return Object.freeze({
    detector: async pixelsOrFrame => validateDetections(await execute("face_detection", pixelsOrFrame), minimumDetectionConfidence),
    embedder: async (pixels, detection) => validateEmbedding(await execute("face_embedding", { pixels, detection })),
    liveness: async ({ frames, challenge }) => {
      if (!Array.isArray(frames) || frames.length < 3 || frames.length > 12 || !challenge || typeof challenge.id !== "string" || typeof challenge.nonce !== "string") {
        throw new BioCoreInferenceAdapterError("CAPTURE_INVALID", "PAD requires a bounded multi-frame capture and server-issued challenge.");
      }
      return validateLiveness(await execute("face_liveness", { frames, challenge }), minimumLivenessConfidence);
    },
    confidenceEvidence
  });
}
