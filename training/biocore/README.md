# ZYNTH BioCore owned-model training

This directory is the controlled training workspace for three independently versioned models. It is not part of the Vercel request runtime and must never run training during a web request or deployment.

## Model tracks

| Track | Initial objective | Required labels |
|---|---|---|
| Face detector | Single-face bounding box and five-point landmarks | bounding box, left/right eye, nose, mouth corners |
| Face embedding | One-to-one verification embedding | pseudonymous identity key; identity-disjoint partitions |
| Presentation-attack detection (PAD) | Bona-fide vs presentation/injection attack classification | bona-fide, print, display replay, mask, camera/API injection |

Each track has its own dataset manifest, model architecture/config, training run, artifact digest, model card and independent evaluation. Do not train a shared multi-task checkpoint until each task's risks and data rights have been separately approved.

## Hard prerequisites

Training is blocked until all of the following are true:

1. The dataset rights holder has granted written permission for the intended training, evaluation, commercial deployment and redistribution (where applicable).
2. Every participant has separately consented to model training. Account-enrolment consent is not training consent.
3. A DPIA, participant information sheet, lawful-basis review, retention/deletion plan and independent privacy/ethics review are approved.
4. The dataset is encrypted at rest, access-controlled, stored outside GitHub, CI, Supabase application tables and Vercel deployment artifacts.
5. The manifest identifies immutable media hashes, pseudonymous participant keys, consent record references, retention deadlines and fixed subject-level splits.
6. The test partition is locked and held by an independent evaluator before training begins.

Do not use public scraping, CCTV, customer KYC images, production enrolment captures, or datasets/checkpoints whose exact rights are unclear. The existing lib/biocore/training-dataset.mjs remains the policy gate for ZYNTH training-consent and metadata eligibility.

## Data layout (outside the repository)

Use an encrypted research volume mounted read-only for evaluation and read/write only for training:

    /secure-biocore-data/
      manifests/
        face_detection.json
        face_embedding.json
        face_liveness.json
      media/
        <sha256>
      splits/
        train.json
        validation.json
        test.lock.json

A manifest record must include: sampleId, mediaSha256, relativePath, participantKey (pseudonymous), task, split, consentPurpose, consentRecordRef, rightsEvidenceRef, privacyApprovalRef, retentionUntil, and task-specific labels. Never put names, email addresses, phone numbers or raw identity documents in the manifest.

## Training design

### 1. Detection

Start with a compact anchor-free detector and five-point landmark head. Train on consented, annotated face crops with bounded illumination, blur, compression, pose and scale augmentation. Report miss rate, false detections per image, landmark error, inference latency and subgroup results by device class and lighting. A detector is not an identity model.

### 2. Embedding

Train a compact embedding network with an angular-margin classification objective (ArcFace-style) over pseudonymous training identities. Validation identities and final test identities must be disjoint from training identities. Calibrate a one-to-one similarity threshold on validation data only. Report FAR, FRR, EER, ROC/DET curves, confidence intervals and device/lighting subgroup results. Do not use the test set to tune the threshold.

### 3. PAD

Train a separate temporal/spatial PAD model using bona-fide samples and controlled, consented attack presentations. Include print, display replay, mask and injection attacks; evaluate unseen devices, attack instruments and capture conditions. Report bona-fide false-reject rate and APCER/BPCER by attack species, not just aggregate accuracy. Active head-turn challenges are an additional signal, not a substitute for PAD.

## Run sequence

1. Complete rights/privacy approvals and prepare the encrypted dataset volume.
2. Freeze and hash manifests; assign subject-level train/validation/test splits once.
3. Run manifest and file-hash preflight; abort on any missing consent, rights evidence, expired retention, hash mismatch or identity leakage.
4. Train each task separately; record source revision, environment lockfile, seed, hyperparameters, hardware, logs and output artifact digest.
5. Evaluate using a locked protocol. The evaluator must not be the model trainer.
6. Feed independently reproduced metrics into lib/biocore/model-evaluation.mjs and the versioned release policy.
7. Register a model only after provenance, evaluation, security and privacy gates pass. Keep production flags off until the full release approval.

## Compute and deployment boundary

Vercel is the application deployment platform, not a suitable GPU training cluster. GitHub stores source and CI checks, not biometric media. Supabase stores application metadata and consent records, not raw research media or model-training datasets. The training job must run on an approved private GPU machine or private compute environment, with encrypted storage and restricted operator access. No external biometric API/provider is required.

## Current status

The repository has model orchestration, ONNX runtime loading, image decoding, adapter contracts, dataset-consent metadata validation and an evaluation-report gate. It does not yet contain approved production model weights, an approved participant dataset, a GPU training run, or measured model accuracy. This workspace must not be interpreted as a trained or production-ready model.
