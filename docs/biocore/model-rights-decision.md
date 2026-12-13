# BioCore model rights decision

Status: no face detector, face-embedding or PAD weights are approved for production.

## YuNet face detector

OpenCV Zoo publishes a dedicated MIT licence for its YuNet model directory. That is useful evidence for the model file's copyright/licence grant, but it does not resolve the provenance and rights of the training data used to create each exact checkpoint. OpenCV Zoo has open requests for training-data provenance and commercial-use clarification. ZYNTH must record the exact upstream revision, file checksum, licence text and rights-holder response before adding a checkpoint to the approved registry.

Candidate status: research-only evaluation candidate; not approved for production until exact artifact and training-data rights are evidenced.

## SFace face embedding

OpenCV Zoo's SFace model directory declares Apache-2.0, but public upstream issues specifically request clarification of the exact checkpoint's training datasets and downstream commercial-use rights. The issue threads remain open in the evidence reviewed for this release. The code or model-directory licence alone is not enough to close the training-data question.

Candidate status: not approved for production. Do not download or package pretrained weights until an authorised upstream response or equivalent legal evidence resolves the exact artifact's provenance and intended use.

## InsightFace weights

InsightFace's source code licence is distinct from the pretrained model package policy. Its published model policy restricts pretrained model use to non-commercial research unless a separate licence is obtained. These pretrained weights are not approved for ZYNTH production.

## ZYNTH-owned alternative

The ZYNTH-owned programme is documented in zynth-owned-data-programme.md. It is planning-only. No participant data may be collected and no model may be trained until independent privacy/legal review, participant materials, lawful basis, budget and evaluation protocol are approved.

## Evidence reviewed

- OpenCV Zoo SFace commercial-use and training-data clarification issue: https://github.com/opencv/opencv_zoo/issues/318
- OpenCV Zoo SFace checkpoint provenance discussion: https://github.com/opencv/opencv_zoo/issues/313
- OpenCV Zoo model repository and model-specific licence files: https://github.com/opencv/opencv_zoo
- InsightFace model licensing policy: https://github.com/deepinsight/insightface

The production model registry must remain empty until each task's exact artifact has a complete provenance record, explicit rights for ZYNTH production use, evaluation report, reviewer and verified SHA-256.
