# ZYNTH BioCore — model and dataset provenance

## Release rule

BioCore must not load a face detector, face embedding model, recognition model, liveness model, or training dataset unless its exact provenance has been reviewed and recorded. A repository's source-code licence does **not** automatically grant rights to its pretrained weights or training data.

This policy is designed for ZYNTH-owned operation. It prohibits outsourced biometric inference APIs, commercial biometric subscriptions, paid model licences, research-only weights, and datasets whose terms do not permit ZYNTH's intended use. Permissively licensed components may be vendored and operated by ZYNTH after review; they are not biometric providers.

## Required evidence for every model

Record all of the following in a reviewed model manifest:

- Stable model identifier, version, task, architecture, source repository and immutable source revision.
- Source-code licence and a copy/link to its licence text.
- Exact weight artifact SHA-256, source URL, weight licence and redistribution/modification/commercial-use rights.
- Every training, validation and evaluation dataset, including dataset version, source, licence, permitted uses, consent/lawful-basis evidence, geographic/demographic coverage, and any exclusions.
- Preprocessing, input dimensions, output format, runtime requirements and model dependencies.
- Model card, known limitations, intended operating threshold and evaluation report.
- SBOM/dependency lock and an owner/reviewer record.

A missing field is a blocker, not permission to infer a right. "Open source", "free", a GitHub badge, or a permissive code licence is not sufficient evidence for model weights or data.

## Allowed provenance classes

1. **ZYNTH-owned:** created by ZYNTH, with documented ownership/assignment of the code, weights and dataset rights, plus lawful collection and consent records where personal data is involved.
2. **Permissive open source:** code and weights have separately verified permissive terms (for example MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, CC0-1.0 or Unlicense); the rights explicitly permit commercial operation, modification and redistribution.
3. **Not allowed:** non-commercial/research-only, evaluation-only, unknown, custom terms requiring payment, restricted weights, unclear dataset rights, or an external inference endpoint.

A model may be free of charge yet still be prohibited for production. The allowlist is intentionally conservative; any new licence type requires a documented legal review before it is added to the validator.

## Dataset requirements

No public face dataset is presumed usable. For each dataset, document the actual licence and source, whether the data subjects consented to the intended biometric training/evaluation use or another documented lawful basis applies, permitted retention and redistribution, age restrictions, geographic and demographic representation, and any downstream model restrictions. Dataset terms must cover the intended ZYNTH deployment and derived weights. Do not put real user face images or templates in GitHub, CI fixtures, issue attachments, or model test artifacts.

Synthetic fixtures may test data contracts and API failure paths, but they cannot establish recognition accuracy or liveness performance.

## Engine integration boundary

The eventual runtime must load only a manifest that passes the provenance validator and whose artifact hash matches the downloaded/bundled bytes. Pin all artifacts by immutable digest; never download "latest" weights at runtime. No inference call may leave ZYNTH-controlled infrastructure. Model loading must fail closed when provenance, hash, configuration or health checks fail.

Recognition and presentation-attack detection are separate capabilities and need separate model records and evaluation reports. A single-image live/fake classifier is not sufficient evidence of robust liveness.

## Approval record

The registry starts empty. No model or dataset is approved by this document. A model is production-eligible only after provenance review, independent evaluation, security/privacy review, and explicit release approval. BioCore production flags remain hard-disabled until those gates pass.
