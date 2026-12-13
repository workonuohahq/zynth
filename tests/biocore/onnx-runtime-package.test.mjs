import test from "node:test";
import assert from "node:assert/strict";

test("loads the pinned self-hosted ONNX Runtime Node binding", async () => {
  const ort = await import("onnxruntime-node");
  assert.equal(typeof ort.InferenceSession?.create, "function");
});
