# ZYNTH-owned training programme: implementation and collection gates

This programme is planning and metadata tooling only. It does not authorise participant recruitment, recording or training.

## Dataset sources and model rights

- Do not use WIDER FACE for ZYNTH production training or validation unless its rights holder provides a licence explicitly permitting the intended use. Published dataset metadata identifies CC BY-NC-ND 4.0 terms; a separate MIT licence on YuNet model files does not by itself establish training dataset rights.
- Do not use CelebA-Spoof for production PAD training: its official repository limits dataset and software use to non-commercial research and education.
- Do not use SFace pretrained weights until exact checkpoint and training-data rights are documented by an authorised rights holder.
- Do not scrape public photos, social media, CCTV, customer KYC records or production enrolment captures.

## Collection controls

Each participant must separately opt into model training. This is distinct from consent to enrol a ZYNTH account biometric. Participation must be voluntary and declining must not affect account access. Withdrawal must stop future use and trigger the documented deletion and retraining assessment.

Before collecting any sample, ZYNTH must complete and approve:
1. Participant information sheet and separate training consent notice.
2. Nigeria Data Protection Act and GAID applicability review and a DPIA vetted by an appropriately accredited Data Protection Officer where required.
3. Purpose, lawful basis, controller/processor roles, retention, access, deletion and cross-border transfer analysis.
4. Independent ethics/privacy review, capture protocol, safeguarding and complaint route.
5. Dataset licence/rights evidence and model-release governance.
6. Budget and independent evaluation plan.

## Technical controls implemented

The training-dataset module validates metadata-only manifests and requires separate ZYNTH_BIOCORE_MODEL_TRAINING consent. It rejects withdrawn consent, non-participant-capture sources, expired retention deadlines and demographic attributes without separate consent. A manifest is not eligible unless dataset rights and privacy review are explicitly marked approved. Split assignment is deterministic and subject-disjoint: all sessions from one participant go to exactly one of train, validation or test.

Only pseudonymous participant keys and media hashes belong in dataset manifests. Raw images and videos must live in a separate encrypted, access-controlled research store; never in Git, CI, issue trackers, analytics or logs. CI tests use synthetic metadata only.

## Initial model plan

1. PAD dataset: consented bona-fide and controlled print, display replay, mask and injection attack capture.
2. Face detection/alignment: train or acquire a checkpoint only with documented rights; evaluate across Nigerian devices and lighting.
3. Face embedding: train a ZYNTH-owned model on separately consented identity-labelled participants; identity-disjoint validation and test.
4. Keep the final test set access-controlled and held by an independent evaluator.
5. Publish model card, artifact hash, dataset manifest hash, evaluation report and reviewer approval for every release.


## Active liveness challenge component

The active-challenge module issues a short-lived random left/right head-turn sequence and checks ordered, server-derived five-point landmark trajectories across multiple frames. It is only one signal: replayed interactive video, camera injection and sophisticated masks can defeat movement-only checks. The production adapter therefore refuses to return live unless a separately validated server-side PAD model also classifies the sequence as bona fide. No PAD model is currently approved or connected, so this adapter cannot activate production verification.
