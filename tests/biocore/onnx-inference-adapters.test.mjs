import test from "node:test";
import assert from "node:assert/strict";
import { createBioCoreOnnxInferenceAdapters } from "../../lib/biocore/onnx-inference-adapters.mjs";
const tensor = { type: "float32", dims: [1, 3, 112, 112], data: new Float32Array(3 * 112 * 112) };
const tasks = ["face_detection", "face_embedding", "face_liveness"];
const makeDeps = overrides => {
  const sessions = Object.fromEntries(tasks.map(task => [task, { inputNames: ["input"], run: async () => ({ output: new Float32Array([1]) }) }]));
  const preprocessors = Object.fromEntries(tasks.map(task => [task, async () => ({ input: tensor })]));
  const decoders = {
    face_detection: async () => [{ confidence: 0.99, landmarks: Array.from({ length: 5 }, (_, i) => ({ x: 20 + i, y: 30 + i })) }],
    face_embedding: async () => new Float32Array(128).fill(1 / Math.sqrt(128)),
    face_liveness: async () => ({ live: true, confidence: 0.97 })
  };
  return { sessions: { ...sessions, ...overrides?.sessions }, preprocessors: { ...preprocessors, ...overrides?.preprocessors }, decoders: { ...decoders, ...overrides?.decoders }, minimumDetectionConfidence: 0.7, minimumLivenessConfidence: 0.8, confidenceEvidence: "test-fixture-only" };
};
test("requires sessions, declared input signatures and calibrated confidence gates", () => {
  assert.throws(() => createBioCoreOnnxInferenceAdapters({ sessions: {}, preprocessors: {}, decoders: {}, minimumDetectionConfidence: 0.7, minimumLivenessConfidence: 0.8, confidenceEvidence: "test" }), error => error.code === "SESSION_MISSING");
  assert.throws(() => createBioCoreOnnxInferenceAdapters({ ...makeDeps(), minimumLivenessConfidence: 0 }), error => error.code === "CONFIDENCE_NOT_CALIBRATED");
});
test("runs detector, embedding and PAD through dedicated model adapters", async () => {
  const adapters = createBioCoreOnnxInferenceAdapters(makeDeps());
  const pixels = new Uint8Array([1, 2, 3]);
  assert.equal((await adapters.detector(pixels)).length, 1);
  assert.equal((await adapters.embedder(pixels, {})).length, 128);
  const live = await adapters.liveness({ frames: [1, 2, 3], challenge: { id: "challenge", nonce: "nonce" } });
  assert.equal(live.live, true);
  assert.equal(adapters.confidenceEvidence, "test-fixture-only");
});
test("rejects malformed dimensions, mismatched tensor data and unexpected input names", async () => {
  const invalidDimensions = createBioCoreOnnxInferenceAdapters(makeDeps({ preprocessors: { face_detection: async () => ({ input: { ...tensor, dims: [0] } }) } }));
  await assert.rejects(invalidDimensions.detector(new Uint8Array([1])), error => error.code === "INPUT_INVALID");
  const mismatchedLength = createBioCoreOnnxInferenceAdapters(makeDeps({ preprocessors: { face_detection: async () => ({ input: { ...tensor, data: new Float32Array(10) } }) } }));
  await assert.rejects(mismatchedLength.detector(new Uint8Array([1])), error => error.code === "INPUT_INVALID");
  const unexpectedName = createBioCoreOnnxInferenceAdapters(makeDeps({ preprocessors: { face_detection: async () => ({ wrong: tensor }) } }));
  await assert.rejects(unexpectedName.detector(new Uint8Array([1])), error => error.code === "INPUT_INVALID");
  const wrongType = createBioCoreOnnxInferenceAdapters(makeDeps({ preprocessors: { face_detection: async () => ({ input: { ...tensor, data: new Float64Array(3 * 112 * 112) } }) } }));
  await assert.rejects(wrongType.detector(new Uint8Array([1])), error => error.code === "INPUT_INVALID");
});
test("does not leak preprocessing exceptions", async () => {
  const adapters = createBioCoreOnnxInferenceAdapters(makeDeps({ preprocessors: { face_detection: async () => { throw new Error("private image bytes"); } } }));
  await assert.rejects(adapters.detector(new Uint8Array([1])), error => error.code === "PREPROCESS_FAILED" && !error.message.includes("private"));
});
test("rejects low-confidence detector output", async () => {
  const adapters = createBioCoreOnnxInferenceAdapters(makeDeps({ decoders: { face_detection: async () => [{ confidence: 0.2, landmarks: Array.from({ length: 5 }, () => ({ x: 10, y: 10 })) }] } }));
  await assert.rejects(adapters.detector(new Uint8Array([1])), error => error.code === "OUTPUT_INVALID");
});
test("rejects malformed detector and embedding output", async () => {
  const badDetector = createBioCoreOnnxInferenceAdapters(makeDeps({ decoders: { face_detection: async () => [{ confidence: 2, landmarks: [] }] } }));
  await assert.rejects(badDetector.detector(new Uint8Array([1])), error => error.code === "OUTPUT_INVALID");
  const badEmbedder = createBioCoreOnnxInferenceAdapters(makeDeps({ decoders: { face_embedding: async () => new Float32Array(128).fill(0) } }));
  await assert.rejects(badEmbedder.embedder(new Uint8Array([1]), {}), error => error.code === "OUTPUT_INVALID");
});
test("fails PAD closed when confidence is below its evidence-backed threshold", async () => {
  const adapters = createBioCoreOnnxInferenceAdapters(makeDeps({ decoders: { face_liveness: async () => ({ live: true, confidence: 0.4 }) } }));
  const result = await adapters.liveness({ frames: [1, 2, 3], challenge: { id: "challenge", nonce: "nonce" } });
  assert.equal(result.live, false);
});
test("rejects liveness without bounded capture and server challenge", async () => {
  const adapters = createBioCoreOnnxInferenceAdapters(makeDeps());
  await assert.rejects(adapters.liveness({ frames: [1], challenge: null }), error => error.code === "CAPTURE_INVALID");
});
test("fails closed when ONNX execution throws", async () => {
  const deps = makeDeps({ sessions: { face_detection: { inputNames: ["input"], run: async () => { throw new Error("sensitive runtime detail"); } } } });
  const adapters = createBioCoreOnnxInferenceAdapters(deps);
  await assert.rejects(adapters.detector(new Uint8Array([1])), error => error.code === "INFERENCE_FAILED" && !error.message.includes("sensitive"));
});
