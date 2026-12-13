# ZYNTH BioCore owned-data programme

Status: programme specification only. This document does not authorise collection.

## Purpose and boundaries

ZYNTH will develop and evaluate its own face-embedding and presentation-attack-detection models if third-party pretrained artifacts cannot be cleared for the intended production use. Training-data collection is separate from account biometric enrolment. Enrolling an account must never silently enrol that person into model training.

Production account faces, KYC records, scraped photographs, social-media images, public CCTV and third-party customer records are prohibited as training data.

## Participant safeguards

Before collecting any image or video, ZYNTH must have an independently reviewed participant information sheet, explicit recorded and revocable research consent, a documented lawful basis, a privacy-impact assessment, a non-coercive recruitment process, a withdrawal route, and approved retention/deletion schedules. Training, validation and independent test participation must be separate choices. Training consent is not account-enrolment consent.

## Dataset design

Record pseudonymous participant ID, consent version, capture session, camera/device class, resolution, lighting, environment, capture protocol, label provenance, annotator/reviewer, permitted use, retention deadline and deletion status. Identity-disjoint train, validation and test splits are mandatory. The independent test set must be held by a reviewer who does not tune the model. No person may occur across splits.

Demographic fairness dimensions may be collected only where lawful, necessary, proportionate and separately consented. Sampling and evaluation must be adequate for relevant Nigerian/African population groups; do not infer sensitive attributes from images.

## Recognition evaluation

Evaluate one-to-one verification only. Report false-match and false-non-match rates at pre-registered operating points, ROC/DET curves, confidence intervals, failure-to-acquire rates, device and lighting strata, and performance across adequately sampled population groups. A single aggregate accuracy figure is insufficient.

## PAD evaluation

The PAD corpus must include consented bona fide presentations and controlled attack instruments: printed-photo, display replay, mask and camera/injection scenarios. Record attack instrument, device, illumination, protocol and ground-truth adjudication. Test unseen attack instruments and devices. Report APCER, BPCER and failure-to-acquire with confidence intervals and protocol details. A challenge-response script or single-frame classifier is not proof of liveness.

Commission independent testing using an ISO/IEC 30107-3-aligned methodology before any production claim. Do not claim iBeta certification or ISO compliance unless independently obtained and documented.

## Security and governance

Raw media must be encrypted in transit and at rest, access-controlled, segregated from production and automatically deleted on a defined schedule. Keep a data inventory, consent ledger, access audit, dataset version manifest and cryptographic hashes. Restrict raw-media access to trained named personnel. Never place biometric samples in Git, CI artifacts, analytics, support tickets or logs.

Every model release must pin source commit, training code, dependency lockfile, dataset manifest and hashes, model artifact hash, training configuration, model card, licence/ownership record, evaluation report and reviewer approval.

## Initial programme decision

Planning and synthetic-pipeline engineering may proceed. Participant recruitment, capture, dataset upload and training must not begin until the information sheet, consent materials, lawful basis, privacy review, budget and independent evaluation plan are approved.
