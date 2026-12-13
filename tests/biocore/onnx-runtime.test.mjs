import test from "node:test";
import assert from "node:assert/strict";
import { loadBioCoreOnnxModels, BioCoreRuntimeError } from "../../lib/biocore/onnx-runtime.mjs";
test("keeps inference closed while the approved registry is empty", async () => {
 await assert.rejects(loadBioCoreOnnxModels({ registry: { releaseEligible: false, models: [] }, modelDirectory: "/private/models" }), error => error instanceof BioCoreRuntimeError && error.code === "MODEL_REGISTRY_CLOSED");
});
test("requires detector, embedding and liveness model manifests", async () => {
 await assert.rejects(loadBioCoreOnnxModels({ registry: { releaseEligible: true, models: [] }, modelDirectory: "/private/models" }), error => error.code === "MODEL_TASK_MISSING");
});
