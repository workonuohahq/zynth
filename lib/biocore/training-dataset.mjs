import { createHash } from "node:crypto";
const PURPOSES=new Set(["face_detection","face_embedding","face_liveness"]);
const SPLITS=new Set(["train","validation","test"]);
const LABELS=new Set(["face","bona_fide","print_attack","display_replay","mask_attack","injection_attack"]);
const HASH=/^[a-f0-9]{64}$/i;
const REQUIRED_CONSENT="ZYNTH_BIOCORE_MODEL_TRAINING";
export class BioCoreDatasetError extends Error{constructor(code,message){super(message);this.name="BioCoreDatasetError";this.code=code;}}
function nonEmpty(v){return typeof v==="string"&&v.trim().length>0;}
function isoDate(v){return nonEmpty(v)&&!Number.isNaN(Date.parse(v));}
export function validateBioCoreDatasetManifest(manifest,{now=new Date()}={}){
 const errors=[];
 if(!manifest||typeof manifest!=="object"||Array.isArray(manifest))return {eligible:false,errors:["manifest must be an object"]};
 for(const field of ["datasetId","version","purpose","createdAt","retentionPolicy","rightsEvidence","rightsStatus","privacyReviewReference","privacyReviewStatus"])if(!nonEmpty(manifest[field]))errors.push("missing "+field);
 if(!PURPOSES.has(manifest.purpose))errors.push("unsupported dataset purpose");
 if(manifest.rightsStatus!=="approved")errors.push("dataset rights are not approved for ZYNTH production use");
 if(manifest.privacyReviewStatus!=="approved")errors.push("privacy review is not approved");
 if(!Array.isArray(manifest.records)||manifest.records.length===0)errors.push("records must be a non-empty array");
 else{
  const ids=new Set();
  manifest.records.forEach((r,i)=>{
   const p="records["+i+"]";
   if(!r||typeof r!=="object"){errors.push(p+" must be an object");return;}
   for(const f of ["recordId","participantKey","mediaSha256","label","consentRecordId","consentVersion","capturedAt","retentionUntil","captureDeviceClass","captureProtocol"])if(!nonEmpty(r[f]))errors.push(p+" missing "+f);
   if(nonEmpty(r.recordId)){if(ids.has(r.recordId))errors.push(p+" duplicates recordId");ids.add(r.recordId);}
   if(!HASH.test(r.mediaSha256||""))errors.push(p+" has invalid mediaSha256");
   if(!LABELS.has(r.label))errors.push(p+" has unsupported label");
   if(!isoDate(r.capturedAt)||!isoDate(r.retentionUntil))errors.push(p+" has invalid capture or retention date");
   else if(Date.parse(r.retentionUntil)<=now.getTime())errors.push(p+" retention deadline has passed");
   if(r.consentPurpose!==REQUIRED_CONSENT)errors.push(p+" lacks separate ZYNTH model-training consent");
   if(r.consentWithdrawn===true)errors.push(p+" consent has been withdrawn");
   if(r.source!=="participant_capture")errors.push(p+" is not a direct participant capture");
   if(r.split!==undefined&&!SPLITS.has(r.split))errors.push(p+" has invalid split");
   if(r.demographicAttributes!==undefined&&r.demographicConsent!==true)errors.push(p+" has demographic attributes without separate consent");
  });
 }
 return {eligible:errors.length===0,errors};
}
export function assignBioCoreSubjectSplit(participantKey,{salt,train=0.70,validation=0.15}={}){
 if(!nonEmpty(participantKey)||!nonEmpty(salt))throw new BioCoreDatasetError("SPLIT_INPUT_INVALID","Participant key and private split salt are required.");
 if(!Number.isFinite(train)||!Number.isFinite(validation)||train<=0||validation<=0||train+validation>=1)throw new BioCoreDatasetError("SPLIT_RATIOS_INVALID","Train and validation ratios must be positive and leave a test split.");
 const digest=createHash("sha256").update(salt).update("\0").update(participantKey).digest();
 const bucket=digest.readUInt32BE(0)/0x1_0000_0000;
 return bucket<train?"train":bucket<train+validation?"validation":"test";
}
export function buildBioCoreIdentityDisjointManifest(manifest,options){
 const validation=validateBioCoreDatasetManifest(manifest,options);
 if(!validation.eligible)throw new BioCoreDatasetError("DATASET_MANIFEST_REJECTED",validation.errors.join("; "));
 const bySubject=new Map();
 for(const r of manifest.records){const split=assignBioCoreSubjectSplit(r.participantKey,options);const old=bySubject.get(r.participantKey);if(old&&old!==split)throw new BioCoreDatasetError("SUBJECT_SPLIT_COLLISION","Participant assigned to multiple splits.");bySubject.set(r.participantKey,split);}
 const records=manifest.records.map(r=>Object.freeze({...r,split:bySubject.get(r.participantKey)}));
 const splitNames=[...new Set(records.map(r=>r.split))].sort();
 return Object.freeze({datasetId:manifest.datasetId,version:manifest.version,purpose:manifest.purpose,records:Object.freeze(records),
 splitCounts:Object.freeze(Object.fromEntries(splitNames.map(s=>[s,records.filter(r=>r.split===s).length]))),
 subjectCounts:Object.freeze(Object.fromEntries(splitNames.map(s=>[s,new Set(records.filter(r=>r.split===s).map(r=>r.participantKey)).size])))});
}
