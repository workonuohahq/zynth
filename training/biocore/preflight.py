#!/usr/bin/env python3
"""Fail-closed preflight for private ZYNTH BioCore training manifests.

Manifest JSON format: {"version": 1, "task": "...", "records": [{...}]}
Raw media must remain on an encrypted research volume outside this repository.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import date
from pathlib import Path
from typing import Any

TASKS = {"face_detection", "face_embedding", "face_liveness"}
TRAINING_PURPOSE = "ZYNTH_BIOCORE_MODEL_TRAINING"
SPLITS = {"train", "validation", "test"}
ATTACK_LABELS = {"bona_fide", "print", "display_replay", "mask", "injection"}


def digest_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def fail(message: str) -> None:
    raise ValueError(message)


def validate(manifest_path: Path, data_root: Path, expected_task: str) -> dict[str, Any]:
    root = data_root.resolve(strict=True)
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if not isinstance(manifest, dict) or manifest.get("version") != 1:
        fail("manifest version 1 is required")
    if manifest.get("task") != expected_task or expected_task not in TASKS:
        fail("manifest task does not match requested supported task")
    records = manifest.get("records")
    if not isinstance(records, list) or not records:
        fail("non-empty records array is required")

    identities: dict[str, str] = {}
    sample_ids: set[str] = set()
    split_counts = {split: 0 for split in SPLITS}
    seen_hashes: set[str] = set()
    today = date.today().isoformat()

    for index, record in enumerate(records):
        prefix = f"records[{index}]"
        if not isinstance(record, dict):
            fail(f"{prefix} must be an object")
        required_strings = (
            "sampleId", "mediaSha256", "relativePath", "participantKey", "split",
            "consentPurpose", "consentRecordRef", "rightsStatus", "rightsEvidenceRef",
            "privacyReviewStatus", "privacyApprovalRef", "retentionUntil",
        )
        for key in required_strings:
            if not isinstance(record.get(key), str) or not record[key].strip():
                fail(f"{prefix}.{key} is required")
        if record["sampleId"] in sample_ids:
            fail(f"{prefix}.sampleId is duplicated")
        sample_ids.add(record["sampleId"])
        if record["consentPurpose"] != TRAINING_PURPOSE:
            fail(f"{prefix} lacks separate model-training consent")
        if record["rightsStatus"] != "approved" or record["privacyReviewStatus"] != "approved":
            fail(f"{prefix} rights and privacy review must both be approved")
        if record["split"] not in SPLITS:
            fail(f"{prefix}.split must be train, validation or test")
        if record["retentionUntil"] < today:
            fail(f"{prefix} retention deadline has expired")
        if expected_task == "face_liveness" and record.get("attackLabel") not in ATTACK_LABELS:
            fail(f"{prefix} has an unsupported PAD attack label")
        if expected_task == "face_embedding" and not record.get("identityLabel"):
            fail(f"{prefix} requires a pseudonymous identityLabel")
        if expected_task == "face_detection" and not isinstance(record.get("annotations"), list):
            fail(f"{prefix} requires face box and landmark annotations")

        participant = record["participantKey"]
        previous_split = identities.setdefault(participant, record["split"])
        if previous_split != record["split"]:
            fail("identity leakage: one participant appears in multiple partitions")

        media_hash = record["mediaSha256"].lower()
        if len(media_hash) != 64 or any(c not in "0123456789abcdef" for c in media_hash):
            fail(f"{prefix}.mediaSha256 must be a SHA-256 hex digest")
        if media_hash in seen_hashes:
            fail(f"{prefix} duplicates a media hash")
        seen_hashes.add(media_hash)

        relative = Path(record["relativePath"])
        if relative.is_absolute() or ".." in relative.parts:
            fail(f"{prefix}.relativePath must stay inside the data root")
        media_path = (root / relative).resolve(strict=True)
        if root not in media_path.parents or not media_path.is_file():
            fail(f"{prefix}.relativePath must resolve to a regular file inside the data root")
        if digest_file(media_path) != media_hash:
            fail(f"{prefix} media SHA-256 mismatch")

        split_counts[record["split"]] += 1

    if any(split_counts[name] == 0 for name in SPLITS):
        fail("train, validation and test must all contain records")
    if len(identities) < 3:
        fail("at least three distinct pseudonymous identities are required across partitions")
    return {
        "eligible": True,
        "task": expected_task,
        "recordCount": len(records),
        "identityCount": len(identities),
        "splitCounts": split_counts,
        "mediaHashesVerified": len(seen_hashes),
        "warning": "Preflight verifies manifest controls and file integrity only; it does not establish dataset rights, consent authenticity, model quality or release eligibility.",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--data-root", required=True, type=Path)
    parser.add_argument("--task", required=True, choices=sorted(TASKS))
    args = parser.parse_args()
    try:
        result = validate(args.manifest, args.data_root, args.task)
    except Exception as error:
        print(json.dumps({"eligible": False, "error": str(error)}), file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
