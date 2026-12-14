/**
 * Strict adapters between approved ONNX sessions and BioCore's face engine.
 *
 * Model-specific tensor preprocessing and output decoding must be supplied by
 * reviewed, version-pinned code. This module deliberately contains no fake
 * detector, embedder, PAD logic, model weights, or guessed tensor layouts.
 */
export class BioCoreInferenceAdapterError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "BioCoreInferenceAdapterError";
    this.code = code;
  }
}

const TASKS = Object.freeze(["face_detection", "face_embedding", "face_liveness"]);

function requireTaskFunction(group, task, label) {
  const fn = group?.[task];
  if (typeof fn !== "function") {
    throw new BioCoreInferenceAdapterError("ADAPTER_MISSING", label + " adapter is not configured for " + task + ".");
  }
  return fn;
}

function validateFeeds(feeds, task) {
  if (!feeds || typeof feeds !== "object" || Array.isArray(feeds)) {
    throw new BioCoreInferenceAdapterError("INPUT_INVALID", "Preprocessor returned invalid ONNX inputs for " + task + ".");
  }
  const entries = Object.entries(feeds);
  if (entries.length === 0 || entries.some(([name, tensor]) =>
    !name || !tensor || typeof tensor !== "object" || !Array.isArray(tensor.dims)
      || !ArrayBuffer.isView(tensor.data) || tensor.dims.length === 0
      || tensor.dims.some(dimension => !Number.isInteger(dimension) || dimension <= 0)
  )) {
    throw new BioCoreInferenceAdapterError("INPUT_INVALID", "ONNX inputs must contain named tensors with bounded positive dimensions.");
  }
  return feeds;
}

function validateDetections(value) {
  if (!Array.isArray(value)) throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "Face detector decoder must return an array.");
  for (const face of value) {
    if (!face || !Number.isFinite(face.confidence) || face.confidence < 0 || face.confidence > 1
      || !Array.isArray(face.landmarks) || face.landmarks.length !== 5
      || face.landmarks.some(point => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
      throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "Face detector output failed validation.");
    }
  }
  return value;
}

function validateEmbedding(value) {
  if (!(value instanceof Float32Array) || value.length < 64 || value.length > 4096) {
    throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "Face embedding must be a Float32Array of 64–4096 values.");
  }
  let normSquared = 0;
  for (const item of value) {
    if (!Number.isFinite(item)) throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "Face embedding contains non-finite values.");
    normSquared += item * item;
  }
  const norm = Math.sqrt(normSquared);
  if (norm < 0.98 || norm > 1.02) throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "Face embedding is not unit-normalized.");
  return value;
}

function validateLiveness(value) {
  if (!value || typeof value.live !== "boolean" || !Number.isFinite(value.confidence)
    || value.confidence < 0 || value.confidence > 1) {
    throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "PAD decoder returned an invalid liveness result.");
  }
  return Object.freeze({ live: value.live, confidence: value.confidence });
}

export function createBioCoreOnnxInferenceAdapters({ sessions, preprocessors, decoders }) {
  const sessionFor = task => sessions instanceof Map ? sessions.get(task) : sessions?.[task];
  for (const task of TASKS) {
    if (typeof sessionFor(task)?.run !== "function") {
      throw new BioCoreInferenceAdapterError("SESSION_MISSING", "An approved ONNX session is required for " + task + ".");
    }
    requireTaskFunction(preprocessors, task, "Preprocessor");
    requireTaskFunction(decoders, task, "Output decoder");
  }

  async function execute(task, input) {
    const preprocess = preprocessors[task];
    const decode = decoders[task];
    const feeds = validateFeeds(await preprocess(input), task);
    let outputs;
    try {
      outputs = await sessionFor(task).run(feeds);
    } catch {
      throw new BioCoreInferenceAdapterError("INFERENCE_FAILED", "The " + task + " model failed during inference.");
    }
    if (!outputs || typeof outputs !== "object" || Array.isArray(outputs)) {
      throw new BioCoreInferenceAdapterError("OUTPUT_INVALID", "ONNX Runtime returned invalid outputs for " + task + ".");
    }
    try {
      return decode(outputs, input);
    } catch {
      throw new BioCoreInferenceAdapterError("OUTPUT_DECODE_FAILED", "The " + task + " model output could not be decoded.");
    }
  }

  return Object.freeze({
    detector: async pixels => validateDetections(await execute("face_detection", pixels)),
    embedder: async (pixels, detection) => validateEmbedding(await execute("face_embedding", { pixels, detection })),
    liveness: async ({ frames, challenge }) => {
      if (!Array.isArray(frames) || frames.length < 3 || frames.length > 12
        || !challenge || typeof challenge.id !== "string" || typeof challenge.nonce !== "string") {
        throw new BioCoreInferenceAdapterError("CAPTURE_INVALID", "PAD requires a bounded multi-frame capture and server-issued challenge.");
      }
      return validateLiveness(await execute("face_liveness", { frames, challenge }));
    }
  });
}
