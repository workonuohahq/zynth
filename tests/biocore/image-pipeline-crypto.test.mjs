import test from "node:test";
import assert from "node:assert/strict";
import { decodeBioCoreImage, alignBioCoreFace112, BioCoreImageError } from "../../lib/biocore/image-pipeline.mjs";
import { encryptBioCoreTemplate, decryptBioCoreTemplate, BioCoreCryptoError } from "../../lib/biocore/template-crypto.mjs";

const landmarks=[{x:35,y:38},{x:65,y:38},{x:50,y:55},{x:39,y:72},{x:61,y:72}];
test("decodes a bounded single-frame RGB image using the injected decoder",async()=>{
 const pixels=new Uint8Array(200*200*3).fill(127);
 const sharpFactory=()=>({
  metadata:async()=>({format:"jpeg",width:200,height:200,pages:1}),
  rotate(){return this;},removeAlpha(){return this;},toColourspace(){return this;},raw(){return this;},
  toBuffer:async()=>({data:pixels,info:{width:200,height:200,channels:3}})
 });
 const decoded=await decodeBioCoreImage(new Uint8Array([1,2,3]),{sharpFactory});
 assert.equal(decoded.width,200);assert.equal(decoded.channels,3);assert.equal(decoded.pixels.length,120000);
});
test("rejects unsupported and animated image formats",async()=>{
 const factory=format=>()=>({metadata:async()=>({format,width:200,height:200,pages:format==="gif"?2:1})});
 await assert.rejects(decodeBioCoreImage(new Uint8Array([1]),{sharpFactory:factory("gif")}),e=>e.code==="IMAGE_FORMAT_REJECTED");
});
test("aligns five facial landmarks to a normalized 112 square",()=>{
 const decoded={width:100,height:100,channels:3,pixels:new Uint8Array(100*100*3).fill(90)};
 const aligned=alignBioCoreFace112(decoded,landmarks);
 assert.equal(aligned.width,112);assert.equal(aligned.height,112);assert.equal(aligned.pixels.length,112*112*3);
});
test("rejects invalid or out-of-frame landmarks",()=>{
 const decoded={width:100,height:100,channels:3,pixels:new Uint8Array(30000)};
 assert.throws(()=>alignBioCoreFace112(decoded,[{x:-1,y:1},...landmarks.slice(1)]),e=>e.code==="LANDMARKS_INVALID");
});
test("encrypts and authenticates template bytes with context-bound AES-GCM",async()=>{
 const key=Buffer.alloc(32,7),provider={
  createDataKey:async()=>({plaintextKey:Buffer.from(key),wrappedKey:"opaque-wrapped-key",keyVersion:"test-kek-v1"}),
  unwrapDataKey:async()=>Buffer.from(key)
 };
 const context={userId:"synthetic-user",enrollmentId:"synthetic-enrollment",templateFormatVersion:"v1",modelVersion:"synthetic-model"};
 const plaintext=Buffer.from([1,2,3,4,5]);
 const envelope=await encryptBioCoreTemplate({plaintext,context,keyProvider:provider});
 const restored=await decryptBioCoreTemplate({envelope,context,keyProvider:provider});
 assert.deepEqual(Buffer.from(restored),plaintext);
 await assert.rejects(decryptBioCoreTemplate({envelope,context:{...context,userId:"other-user"},keyProvider:provider}),e=>e.code==="DECRYPTION_FAILED");
});
test("refuses to encrypt without a managed key provider",async()=>{
 await assert.rejects(encryptBioCoreTemplate({plaintext:new Uint8Array([1]),context:{userId:"u",enrollmentId:"e",templateFormatVersion:"v1",modelVersion:"m"}}),e=>e instanceof BioCoreCryptoError&&e.code==="KEY_PROVIDER_UNAVAILABLE");
});


test("runs server-side decode, detector adapter and alignment as one pipeline",async()=>{
 const pixels=new Uint8Array(200*200*3).fill(80);
 const sharpFactory=()=>({
  metadata:async()=>({format:"jpeg",width:200,height:200,pages:1}),
  rotate(){return this;},removeAlpha(){return this;},toColourspace(){return this;},raw(){return this;},
  toBuffer:async()=>({data:pixels,info:{width:200,height:200,channels:3}})
 });
 const {processBioCoreImageFrame}=await import("../../lib/biocore/image-pipeline.mjs");
 const result=await processBioCoreImageFrame(new Uint8Array([1]),{
  sharpFactory,
  detector:async frame=>{
   assert.equal(frame.width,200);assert.equal(frame.channels,3);
   return [{confidence:0.99,landmarks:[{x:65,y:65},{x:95,y:65},{x:80,y:82},{x:69,y:99},{x:91,y:99}]}];
  }
 });
 assert.equal(result.alignedFace.width,112);assert.equal(result.detectorConfidence,0.99);
});
