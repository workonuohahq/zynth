import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

MODULE_PATH = Path(__file__).with_name("preflight.py")
SPEC = importlib.util.spec_from_file_location("biocore_preflight", MODULE_PATH)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class PreflightTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.records = []
        for index, split in enumerate(("train", "validation", "test")):
            payload = f"synthetic-only-{index}".encode()
            media = self.root / f"{index}.bin"
            media.write_bytes(payload)
            self.records.append({
                "sampleId": f"sample-{index}",
                "mediaSha256": MODULE.hashlib.sha256(payload).hexdigest(),
                "relativePath": f"{index}.bin",
                "participantKey": f"participant-{index}",
                "split": split,
                "consentPurpose": MODULE.TRAINING_PURPOSE,
                "consentRecordRef": f"synthetic-consent-{index}",
                "rightsStatus": "approved",
                "rightsEvidenceRef": f"synthetic-rights-{index}",
                "privacyReviewStatus": "approved",
                "privacyApprovalRef": f"synthetic-privacy-{index}",
                "retentionUntil": "2999-12-31",
                "identityLabel": f"synthetic-id-{index}",
            })
        self.manifest = self.root / "manifest.json"
        self.write_manifest()

    def tearDown(self):
        self.temp.cleanup()

    def write_manifest(self):
        self.manifest.write_text(json.dumps({"version": 1, "task": "face_embedding", "records": self.records}))

    def test_accepts_synthetic_identity_disjoint_manifest(self):
        result = MODULE.validate(self.manifest, self.root, "face_embedding")
        self.assertTrue(result["eligible"])
        self.assertEqual(result["identityCount"], 3)

    def test_rejects_identity_leakage(self):
        self.records[1]["participantKey"] = self.records[0]["participantKey"]
        self.write_manifest()
        with self.assertRaisesRegex(ValueError, "identity leakage"):
            MODULE.validate(self.manifest, self.root, "face_embedding")

    def test_rejects_missing_training_consent(self):
        self.records[0]["consentPurpose"] = "ACCOUNT_ENROLMENT"
        self.write_manifest()
        with self.assertRaisesRegex(ValueError, "separate model-training consent"):
            MODULE.validate(self.manifest, self.root, "face_embedding")

    def test_rejects_media_hash_mismatch(self):
        self.records[0]["mediaSha256"] = "0" * 64
        self.write_manifest()
        with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
            MODULE.validate(self.manifest, self.root, "face_embedding")

    def test_rejects_expired_retention(self):
        self.records[0]["retentionUntil"] = "2000-01-01"
        self.write_manifest()
        with self.assertRaisesRegex(ValueError, "retention deadline"):
            MODULE.validate(self.manifest, self.root, "face_embedding")


if __name__ == "__main__":
    unittest.main()
