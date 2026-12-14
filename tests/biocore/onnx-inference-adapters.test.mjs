import test from "node:test";
import assert from "node:assert/strict";
import { createBioCoreOnnxInferenceAdapters } from "../../lib/biocore/onnx-inference-adapters.mjs";

const tensor = { dims: [1, 3, 112, 112], data: new Float32Array(3 * 112 * 112) };
const tasks = ["face_detection", "face_embedding", "face_liveness"];
const makeDeps = overrides => {
  const sessions = Object.fromEntries(tasks.map(task => [task, { run: async () => ({ output: new Float32Array([1]) }) }]));
  const preprocessors = Object.fromEntries(tasks.map(task => [task, async () => ({ input: tensor })]));
  const decoders = {
    face_detection: async () => [{ confidence: 0.99, landmarks: Array.from({ length: 5 }, (_, i) => ({ x: 20 + i, y: 30 + i })) }],
    face_embedding: async () => new Float32Array(128).fill(1 / Math.sqrt(128)),
    face_liveness: async () => ({ live: true, confidence: 0.97 })
  };
  return { sessions: { ...sessions, ...overrides?.sessions }, preprocessors: { ...preprocessors, ...overrides?.preprocessors }, decoders: { ...decoders, ...overrides?.decoders } };
};

test("requires all three ONNX sessions and task adapters", () => {
  assert.throws(() => createBioCoreOnnxInferenceAdapters({ sessions: {}, preprocessors: {}, decoders: {} }), error => error.code === "SESSION_MISSING");
});

test("runs detector, embedding and PAD through their dedicated model adapters", async () => {
  const adapters = createBioCoreOnnxInferenceAdapters(makeDeps());
  const pixels = new Uint8Array([1, 2, 3]);
  assert.equal((await adapters.detector(pixels)).length, 1);
  assert.equal((await adapters.embedder(pixels, {})).length, 128);
  const live = await adapters.liveness({ frames: [1, 2, 3], challenge: { id: "challenge", nonce: "nonce" } });
  assert.equal(live.live, true);
});

test("rejects malformed or oversized ONNX input tensors before execution", async () => {
  const invalidDimensions = createBioCoreOnnxInferenceAdapters(makeDeps({ preprocessors: { face_detection: async () => ({ input: { dims: [0], data: new Float32Array(1) } }) } }));
  await assert.rejects(invalidDimensions.detector(new Uint8Array([1])), error => error.code === "INPUT_INVALID");
  const mismatchedLength = createBioCoreOnnxInferenceAdapters(makeDeps({ preprocessors: { face_detection: async () => ({ input: { dims: [1, 3, 112, 112], data: new Float32Array(10) } }) } }));
  await assert.rejects(mismatchedLength.detector(new Uint8Array([1])), error => error.code === "INPUT_INVALID");
});

test("does not leak preprocessing exceptions", async () => {
  const adapters = createBioCoreOnnxInferenceAdapters(makeDeps({ preprocessors: { face_detection: async () => { throw new Error("private image bytes"); } } }));
  await assert.rejects(adapters.detector(new Uint8Array([1])), error => error.code === "PREPROCESS_FAILED" && !error.message.includes("private"));
});

test("rejects malformed detector and embedding output", async () => {
  const badDetector = createBioCoreOnnxInferenceAdapters(makeDeps({ decoders: { face_detection: async () => [{ confidence: 2, landmarks: [] }] } }));
  await assert.rejects(badDetector.detector(new Uint8Array([1])), error => error.code === "OUTPUT_INVALID");
  const badEmbedder = createBioCoreOnnxInferenceAdapters(makeDeps({ decoders: { face_embedding: async () => new Float32Array(128).fill(0) } }));
  await assert.rejects(badEmbedder.embedder(new Uint8Array([1]), {}), error => error.code === "OUTPUT_INVALID");
});

test("rejects liveness without a bounded capture and server challenge", async () => {
  const adapters = createBioCoreOnnxInferenceAdapters(makeDeps());
  await assert.rejects(adapters.liveness({ frames: [1], challenge: null }), error => error.code === "CAPTURE_INVALID");
});

test("fails closed when ONNX execution throws", async () => {
  const deps = makeDeps({ sessions: { face_detection: { run: async () => { throw new Error("sensitive runtime detail"); } } } });
  const adapters = createBioCoreOnnxInferenceAdapters(deps);
  await assert.rejects(adapters.detector(new Uint8Array([1])), error => error.code === "INFERENCE_FAILED" && !error.message.includes("sensitive"));
});
