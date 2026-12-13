# BioCore inference engine architecture

## Current implementation status

The engine orchestration and ONNX model-loader boundaries are implemented. The repository does not yet contain approved model weights, image decoding/preprocessing, a detector-specific output decoder, a recognition model adapter, or a presentation-attack detection model adapter. The registry remains empty and production inference remains disabled. Unit tests use synthetic arrays and mocked model adapters; they do not measure biometric accuracy or prove liveness.

## Runtime choice

ZYNTH is targeting ONNX Runtime Node.js for server-side CPU inference. The official runtime supports Node.js 16+ (Node 20+ recommended) and prebuilt CPU binaries for Linux x64 and arm64. ZYNTH currently targets Node 22.12+ on Vercel. The production route must be tested against the actual Vercel Linux runtime and deployment package limits before enabling the native runtime package.

The inference path is server-side. Browser camera capture may gather a bounded challenge sequence, but the server must perform detection, liveness and embedding extraction itself. Client-provided embeddings, similarity scores or live flags are never trusted.

## Required pipeline

1. Validate a short, time-ordered multi-frame capture and a server-issued, single-use challenge.
2. Run presentation-attack detection over the sequence; reject on missing or uncertain PAD result.
3. Detect exactly one face and validate quality/landmarks.
4. Align and preprocess using the selected model's documented transform.
5. Generate a normalized embedding using the approved recognition model.
6. Compare only against the current user's active, compatible enrolled template (1:1 verification); never perform cross-user identification.
7. Return a minimal decision and correlation ID. Do not log frames, embeddings, templates or scores.
8. Encrypt templates before persistence and keep keys outside ordinary database/application roles.

## Failure policy

The engine fails closed if any required model is missing, provenance validation fails, the model file hash differs, runtime loading fails, the challenge is invalid/expired/reused, liveness is uncertain, face count is not exactly one, the embedding is malformed, or the stored template version is incompatible.

The face-engine module enforces orchestration sequence and input/output invariants. It is not a substitute for model adapters or a validated PAD implementation.

## Model selection blockers discovered

- YuNet face detection has a documented MIT model licence and published WIDER Face detection metrics. Exact dataset/derived-weight provenance still needs a recorded rights review for ZYNTH's intended use.
- OpenCV Zoo's SFace directory describes its model files as Apache-2.0. Open upstream questions specifically ask for training-data provenance and commercial-use clarification. Until resolved with evidence, ZYNTH must not mark SFace weights approved.
- MiniFASNet-based anti-spoofing weights are described in some open-source distributions as Apache-2.0, but available model cards report undisclosed upstream training data and no known ISO/IEC 30107-3/iBeta evaluation. A permissive weights licence alone does not make spoof resistance adequate.

No candidate is approved by this memo. The next gate is an evidence-backed decision on weights/data or a ZYNTH-owned training programme using appropriately consented/licensed data.

## Vercel deployment constraints

The server-side ONNX package must be pinned in the lockfile and tested on Vercel's actual Node.js runtime. Model artifacts must be immutable, digest-pinned build assets or private server-side assets; never download a moving latest model at runtime. Deployment size, cold start, memory, concurrency, CPU time and request body limits must be measured. No large-functions feature or external hosting spend is enabled by this change.
