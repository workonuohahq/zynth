# BioCore ONNX inference adapters

This module is the small, self-hosted boundary between ONNX Runtime sessions and the BioCore face engine.

- It requires separate detector, embedding and presentation-attack-detection (PAD) sessions.
- Each model requires an explicit preprocessing function and output decoder. Tensor names, shapes, normalization and output semantics are model-specific and must not be guessed.
- Detector output is checked for confidence and five landmarks; embeddings must be finite, 64–4096-dimensional and unit-normalized; PAD output must explicitly return a boolean live decision and bounded confidence.
- Runtime errors are converted to generic errors so model internals and captured data are not copied into logs or user-facing responses.
- This is an adapter contract, not a trained model. It does not detect faces, produce embeddings or establish liveness by itself.

No production model is currently approved. Do not register placeholder weights or synthetic decoders as production models. Keep all BioCore release flags disabled until exact model artifacts, code, training-data rights, independent evaluation and security review are approved.
