/**
 * ZYNTH BioCore face-engine orchestration.
 * Neural-network adapters must be supplied by provenance-approved server code.
 * Client-supplied embeddings and scores are never accepted by this interface.
 */
export class BioCoreEngineError extends Error {
  constructor(code, message) { super(message); this.name = "BioCoreEngineError"; this.code = code; }
}
function assertFrames(frames) {
  if (!Array.isArray(frames) || frames.length < 3 || frames.length > 12) throw new BioCoreEngineError("INVALID_CAPTURE", "A bounded multi-frame capture is required.");
  for (const frame of frames) {
    if (!frame || typeof frame !== "object" || !Number.isFinite(frame.capturedAt)) throw new BioCoreEngineError("INVALID_CAPTURE", "Capture frame metadata is invalid.");
    if (!(frame.pixels instanceof Uint8Array) || frame.pixels.length === 0) throw new BioCoreEngineError("INVALID_CAPTURE", "Capture frame pixels are invalid.");
  }
  const times = frames.map(frame => frame.capturedAt);
  if (times.some((time, index) => index > 0 && time <= times[index - 1])) throw new BioCoreEngineError("INVALID_CAPTURE", "Capture frames must be strictly time-ordered.");
  if (times[times.length - 1] - times[0] > 15000) throw new BioCoreEngineError("CAPTURE_TOO_LONG", "Capture exceeded the allowed time window.");
}
function validateEmbedding(embedding) {
  if (!(embedding instanceof Float32Array) || embedding.length < 64 || embedding.length > 4096) throw new BioCoreEngineError("INVALID_MODEL_OUTPUT", "Face embedding dimensions are invalid.");
  let normSquared = 0;
  for (const value of embedding) {
    if (!Number.isFinite(value)) throw new BioCoreEngineError("INVALID_MODEL_OUTPUT", "Face embedding contains non-finite values.");
    normSquared += value * value;
  }
  const norm = Math.sqrt(normSquared);
  if (norm < 0.98 || norm > 1.02) throw new BioCoreEngineError("INVALID_MODEL_OUTPUT", "Face embedding is not unit-normalized.");
  return embedding;
}
function cosineSimilarity(left, right) {
  if (!(left instanceof Float32Array) || !(right instanceof Float32Array) || left.length !== right.length) throw new BioCoreEngineError("TEMPLATE_INCOMPATIBLE", "Stored biometric template is incompatible.");
  validateEmbedding(left);
  validateEmbedding(right);
  let dot = 0;
  for (let i = 0; i < left.length; i += 1) dot += left[i] * right[i];
  return Math.max(-1, Math.min(1, dot));
}
export function createBioCoreFaceEngine({ detector, embedder, liveness, threshold, thresholdEvidence }) {
  if (typeof detector !== "function" || typeof embedder !== "function" || typeof liveness !== "function") throw new BioCoreEngineError("ENGINE_NOT_CONFIGURED", "Face detection, embedding and liveness adapters are all required.");
  if (!Number.isFinite(threshold) || threshold < -1 || threshold > 1 || typeof thresholdEvidence !== "string" || !thresholdEvidence.trim()) throw new BioCoreEngineError("THRESHOLD_NOT_CALIBRATED", "A validated operating threshold and evaluation evidence are required.");
  async function inspect(frames, challenge) {
    assertFrames(frames);
    if (!challenge || typeof challenge.id !== "string" || typeof challenge.nonce !== "string" || typeof challenge.purpose !== "string") throw new BioCoreEngineError("CHALLENGE_REQUIRED", "A server-issued biometric challenge is required.");
    const pad = await liveness({ frames, challenge });
    if (!pad || pad.live !== true || !Number.isFinite(pad.confidence) || pad.confidence < 0 || pad.confidence > 1) throw new BioCoreEngineError("LIVENESS_REJECTED", "Liveness could not be established.");
    const detections = await detector(frames[frames.length - 1].pixels);
    if (!Array.isArray(detections) || detections.length !== 1) throw new BioCoreEngineError("FACE_COUNT_INVALID", "Exactly one clear face must be present.");
    const embedding = validateEmbedding(await embedder(frames[frames.length - 1].pixels, detections[0]));
    return { embedding, livenessConfidence: pad.confidence };
  }
  return Object.freeze({
    async createEnrollmentTemplate({ frames, challenge }) {
      const result = await inspect(frames, challenge);
      return Object.freeze({ embedding: result.embedding, livenessConfidence: result.livenessConfidence });
    },
    async verifyOneToOne({ frames, challenge, enrolledEmbedding }) {
      const result = await inspect(frames, challenge);
      const similarity = cosineSimilarity(result.embedding, enrolledEmbedding);
      return Object.freeze({ matched: similarity >= threshold, similarity, livenessConfidence: result.livenessConfidence, thresholdEvidence });
    }
  });
}
