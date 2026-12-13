import test from "node:test";
import assert from "node:assert/strict";
import { createBioCoreFaceEngine, BioCoreEngineError } from "../../lib/biocore/face-engine.mjs";
const frames = [0, 100, 200].map(capturedAt => ({ capturedAt, pixels: new Uint8Array([1, 2, 3]) }));
const challenge = { id: "server-challenge", nonce: "server-nonce", purpose: "enrollment" };
const embedding = new Float32Array(128).fill(1 / Math.sqrt(128));
const dependencies = { detector: async () => [{ box: [0, 0, 100, 100] }], embedder: async () => embedding, liveness: async () => ({ live: true, confidence: 0.99 }), threshold: 0.8, thresholdEvidence: "synthetic unit-test threshold only" };
test("requires all three server-side model adapters", () => { assert.throws(() => createBioCoreFaceEngine({ detector: async () => [], threshold: 0.8, thresholdEvidence: "test" }), BioCoreEngineError); });
test("requires calibrated threshold evidence", () => { assert.throws(() => createBioCoreFaceEngine({ ...dependencies, thresholdEvidence: "" }), /threshold/i); });
test("requires a server challenge and ordered multi-frame capture", async () => {
 const engine = createBioCoreFaceEngine(dependencies);
 await assert.rejects(engine.createEnrollmentTemplate({ frames, challenge: null }), /challenge/i);
 await assert.rejects(engine.createEnrollmentTemplate({ frames: [frames[1], frames[0], frames[2]], challenge }), /time-ordered/i);
});
test("never creates a template when liveness fails", async () => {
 const engine = createBioCoreFaceEngine({ ...dependencies, liveness: async () => ({ live: false, confidence: 0.2 }) });
 await assert.rejects(engine.createEnrollmentTemplate({ frames, challenge }), /Liveness/i);
});
test("requires exactly one detected face", async () => {
 const engine = createBioCoreFaceEngine({ ...dependencies, detector: async () => [{}, {}] });
 await assert.rejects(engine.createEnrollmentTemplate({ frames, challenge }), /Exactly one/i);
});
test("creates a synthetic template only after liveness and face-count checks", async () => {
 const result = await createBioCoreFaceEngine(dependencies).createEnrollmentTemplate({ frames, challenge });
 assert.equal(result.embedding.length, 128); assert.equal(result.livenessConfidence, 0.99);
});
test("performs one-to-one similarity only after liveness", async () => {
 const result = await createBioCoreFaceEngine(dependencies).verifyOneToOne({ frames, challenge, enrolledEmbedding: embedding });
 assert.equal(result.matched, true); assert.ok(result.similarity > 0.99); assert.equal(result.thresholdEvidence, "synthetic unit-test threshold only");
});
test("rejects incompatible and non-finite embeddings", async () => {
 const engine = createBioCoreFaceEngine(dependencies);
 await assert.rejects(engine.verifyOneToOne({ frames, challenge, enrolledEmbedding: new Float32Array(64).fill(1 / 8) }), /incompatible/i);
 const invalid = new Float32Array(128).fill(1 / Math.sqrt(128)); invalid[0] = Number.NaN;
 await assert.rejects(engine.verifyOneToOne({ frames, challenge, enrolledEmbedding: invalid }), /non-finite/i);
});
