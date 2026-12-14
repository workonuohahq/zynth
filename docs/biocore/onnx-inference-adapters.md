# BioCore ONNX inference adapters

This module is the small, self-hosted boundary between approved ONNX sessions and the BioCore face engine.

- It requires separate detector, embedding and presentation-attack-detection (PAD) sessions.
- Every session must expose its declared input names. Preprocessors must return actual ONNX Runtime tensor objects with matching names, supported tensor types, bounded dimensions and buffers; plain dimension/data objects are test fixtures, not a production inference contract.
- Each model requires explicit preprocessing and output decoding. Tensor names, shapes, normalization and output semantics are model-specific and must not be guessed.
- Detector confidence and PAD confidence gates are mandatory constructor inputs and must be backed by model-specific evaluation evidence. The adapter does not invent or select production thresholds.
- Detector output is checked for calibrated confidence and five landmarks; embeddings must be finite, 64–4096-dimensional and unit-normalized; PAD output must explicitly return a boolean live decision and bounded confidence.
- PAD confidence below its approved threshold is converted to a fail-closed non-live result.
- Runtime errors are converted to generic errors so model internals and captured data are not copied into logs or user-facing responses.
- The detector accepts either the face engine's pixel buffer or the image pipeline's decoded-frame object; model-specific preprocessors must explicitly handle the chosen input form.
- This is an adapter contract, not a trained model. It does not detect faces, produce embeddings or establish liveness by itself.

No production model is currently approved. Do not register placeholder weights or synthetic decoders as production models. Keep all BioCore release flags disabled until exact model artifacts, code, training-data rights, calibrated thresholds, independent evaluation and security review are approved.
