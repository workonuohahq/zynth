import test from "node:test";
import assert from "node:assert/strict";
import {validateBioCoreDatasetManifest,assignBioCoreSubjectSplit,buildBioCoreIdentityDisjointManifest,BioCoreDatasetError} from "../../lib/biocore/training-dataset.mjs";
function record(recordId,participantKey,extra={}){return {recordId,participantKey,mediaSha256:"a".repeat(64),label:"bona_fide",consentRecordId:"consent-"+participantKey,consentVersion:"v1",consentPurpose:"ZYNTH_BIOCORE_MODEL_TRAINING",consentWithdrawn:false,capturedAt:"2026-10-01T10:00:00.000Z",retentionUntil:"2028-10-01T10:00:00.000Z",captureDeviceClass:"mobile-front-camera",captureProtocol:"PAD-v1",source:"participant_capture",...extra};}
function manifest(records){return {datasetId:"zynth-pad-pilot",version:"0.1.0",purpose:"face_liveness",createdAt:"2026-12-13T00:00:00.000Z",retentionPolicy:"delete raw media 90 days after adjudication",rightsEvidence:"participant consent protocol v1",rightsStatus:"approved",privacyReviewReference:"review-approval-123",privacyReviewStatus:"approved",records};}
test("requires separate model-training consent",()=>{assert.equal(validateBioCoreDatasetManifest(manifest([record("r1","p1")])).eligible,true);assert.equal(validateBioCoreDatasetManifest(manifest([record("r2","p2",{consentPurpose:"ACCOUNT_BIOMETRIC_ENROLMENT"})])).eligible,false);});
test("rejects withdrawn consent, third-party sources and unconsented demographics",()=>{for(const extra of [{consentWithdrawn:true},{source:"public_web_scrape"},{demographicAttributes:{group:"unknown"}}])assert.equal(validateBioCoreDatasetManifest(manifest([record("r","p",extra)])).eligible,false);});
test("assigns participants deterministically",()=>{const a=assignBioCoreSubjectSplit("participant-123",{salt:"private-ci-salt"});assert.equal(a,assignBioCoreSubjectSplit("participant-123",{salt:"private-ci-salt"}));assert.ok(["train","validation","test"].includes(a));});
test("keeps all sessions for a participant in one split",()=>{const result=buildBioCoreIdentityDisjointManifest(manifest([record("r1","p1"),record("r2","p1"),record("r3","p2")]),{salt:"private-ci-salt"});assert.equal(result.records[0].split,result.records[1].split);assert.equal(new Set(result.records.filter(r=>r.participantKey==="p1").map(r=>r.split)).size,1);});
test("rejects invalid split ratios and incomplete manifests",()=>{assert.throws(()=>assignBioCoreSubjectSplit("p",{salt:"x",train:0.9,validation:0.2}),e=>e.code==="SPLIT_RATIOS_INVALID");assert.throws(()=>buildBioCoreIdentityDisjointManifest(manifest([record("r","p",{consentWithdrawn:true})]),{salt:"x"}),e=>e instanceof BioCoreDatasetError);});

test("rejects datasets without explicit rights and privacy approval",()=>{
 const m=manifest([record("r","p")]);
 m.rightsStatus="pending";
 assert.equal(validateBioCoreDatasetManifest(m).eligible,false);
 m.rightsStatus="approved";m.privacyReviewStatus="pending";
 assert.equal(validateBioCoreDatasetManifest(m).eligible,false);
});
