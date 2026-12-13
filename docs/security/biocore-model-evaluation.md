# ZYNTH BioCore model evaluation — research gate

Date: 2026-12-13
Decision: no model approved for production; no weights or inference dependencies added.
Target runtime: Vercel Node.js Functions; database: Supabase PostgreSQL.

## Evaluation principles

Separate face detection, 1:1 identity comparison and presentation-attack detection (PAD). A detector is not a recognizer; a recognizer is not a liveness system. Reported benchmark accuracy is not an operational false-accept rate. No model is approved without provenance, reproducible tests, demographic evaluation, and presentation-attack testing.

## Candidate 1 — YuNet face detection

Upstream: https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet

The upstream model directory publishes a MIT licence and benchmark results for detection (easy AP 0.8844, medium AP 0.8656, hard AP 0.7503). This is a face detector only. It cannot identify a person or establish liveness.

Assessment: viable lightweight detector candidate for a controlled proof-of-concept, subject to pinned model digest, device/lighting tests, licence notice retention and bundle/runtime benchmark. Not production-approved.

## Candidate 2 — SFace 1:1 recognition

Upstream: https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface

The model directory states Apache-2.0 for its files and reports 0.9940 accuracy for the SFace model in its own evaluation table. The published README does not provide enough operational detail for ZYNTH to translate that figure into false-match/false-non-match rates at a chosen threshold, nor does it provide the required demographic, camera, age, lighting and attack performance evidence.

Assessment: plausible 1:1 embedding candidate for an isolated lab benchmark. Require immutable model hash, upstream provenance, exact evaluation protocol, and a fresh ZYNTH validation set. Do not use for 1:N search; no vector database is needed for this product's 1:1 flow. Not production-approved.

## Candidate 3 — MiniVision Silent-Face-Anti-Spoofing / MiniFASNet

Upstream: https://github.com/minivision-ai/Silent-Face-Anti-Spoofing

The source repository is Apache-2.0 and publishes MiniFASNet architectures and a demo. Its English README reports vendor/project performance for an Android APK and notes that results depend on camera model and scene. The README's displayed high-precision model is private. The public material reviewed here is not an independent ISO/IEC 30107-3 or iBeta laboratory evaluation, and does not establish that the public weights meet ZYNTH's risk threshold or demographic requirements.

Assessment: research-only PAD candidate. Verify the exact weight files, hashes, training-data provenance and applicable model-weight licence independently; do not infer that a repository source-code licence alone settles every model/data right. No PAD model is approved.

## Vercel feasibility constraints

Official limits reference: https://vercel.com/docs/functions/limitations

Current documented Hobby Node.js Functions use 2 GB / 1 vCPU. Standard function bundles are limited to 250 MB uncompressed, and the default request/response payload cap is 4.5 MB. Vercel has announced beta options for 5 GB Large Functions and 20 MiB request bodies, but the larger request-body beta requires Performance memory (4 GB), which is not available on Hobby. Do not assume those betas are available to this project.

Implications:
- No GPU is available in the current architecture.
- Python/OpenCV and ONNX runtime dependencies may exceed the standard bundle or cold-start budget.
- CPU inference must be measured under real Vercel function constraints; a model that works locally is not automatically deployable.
- Never weaken PAD, crop quality, frame quality, or attack coverage merely to fit a payload limit.
- If a defensible PAD pipeline cannot run within Vercel's available compute and payload limits, stop the biometric release. Do not quietly outsource inference or add another host.

## Required benchmark protocol

For each candidate, pin the repository commit, exact model file, SHA-256, licence text, runtime version and preprocessing parameters. Benchmark:
- cold-start and warm p50/p95/p99 latency;
- peak resident memory and CPU time;
- compressed deployment bundle size;
- input bytes, frame count and peak memory per request;
- concurrent request behaviour, timeout rate and cost per completed verification;
- false match rate (FMR), false non-match rate (FNMR), APCER and BPCER at documented thresholds;
- performance stratified across relevant, lawfully collected demographic and capture-condition cohorts;
- print, screen replay, video replay, virtual-camera injection, mask and other relevant presentation attacks.

Use only consented, lawfully sourced test material. Do not put face media or model weights in this public GitHub repository or application logs. An independent PAD evaluation is required before production.

## Current recommendation

Proceed only with a YuNet + SFace 1:1 lab proof-of-concept after dependency/security remediation and legal review. Keep PAD unresolved; MiniFASNet remains a research candidate, not a trusted liveness decision-maker. No face model is installed, loaded or callable by the production routes.

## Platform security blocker discovered during this work

The current package declares Next.js 14.2.32. GitHub Actions' npm install reports one high and one critical dependency vulnerability and warns that this Next.js release is affected by published security advisories. The Next.js December 2025 advisory identifies a fixed 14.2.35 release for its then-current issue, but later 2026 advisories affect the 14.2 line; third-party advisory aggregation reports 15.5.29 or later as a remediation floor for the current 14.x vulnerabilities. The app should be moved to a supported, patched Next.js line after a compatibility and regression plan. Do not deploy biometric capability before this is resolved.

References:
- https://nextjs.org/blog/security-update-2025-12-11
- https://npmscan.io/package/npm/next%4014.2
- https://vercel.com/docs/functions/limitations


## Data-region and residency gate

The current Vercel deployment metadata shows the application's functions in iad1 (Washington, D.C., USA), while the Supabase database is in eu-west-1 (Ireland). The BioCore-only function pattern is therefore pinned in vercel.json to dub1 (Dublin, eu-west-1), without changing the rest of the application. A CI test protects this setting.

This reduces cross-region movement for BioCore requests and database access; it is not a guarantee that all processing or operational metadata remains in Ireland. Vercel's compliance documentation states that Vercel and its service providers may process data in the United States and other locations. Complete a processor/DPA and cross-border transfer assessment before any biometric data is submitted. Verify the actual deployed function region from Vercel deployment metadata and runtime telemetry after deployment.

References:
- https://vercel.com/docs/functions/configuring-functions/region
- https://vercel.com/docs/regions
- https://vercel.com/docs/security/compliance
