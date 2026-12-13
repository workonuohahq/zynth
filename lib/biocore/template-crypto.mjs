/**
 * Envelope encryption primitives for biometric templates.
 * Production use requires a separately reviewed managed key-provider adapter.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export class BioCoreCryptoError extends Error {
  constructor(code,message){super(message);this.name="BioCoreCryptoError";this.code=code;}
}
function assertContext(context){
  for(const field of ["userId","enrollmentId","templateFormatVersion","modelVersion"])
    if(typeof context?.[field]!=="string"||!context[field].trim())throw new BioCoreCryptoError("ENCRYPTION_CONTEXT_INVALID","All template encryption context fields are required.");
  return Buffer.from(JSON.stringify({purpose:"zynth.biocore.template.v1",userId:context.userId,enrollmentId:context.enrollmentId,templateFormatVersion:context.templateFormatVersion,modelVersion:context.modelVersion}));
}
function validateKey(key){if(!(key instanceof Uint8Array)||key.byteLength!==32)throw new BioCoreCryptoError("DATA_KEY_INVALID","A 256-bit data-encryption key is required.");}

export async function encryptBioCoreTemplate({plaintext,context,keyProvider}){
  if(!(plaintext instanceof Uint8Array)||plaintext.byteLength===0||plaintext.byteLength>64*1024)throw new BioCoreCryptoError("TEMPLATE_SIZE_INVALID","Template payload is outside the supported size.");
  if(!keyProvider||typeof keyProvider.createDataKey!=="function")throw new BioCoreCryptoError("KEY_PROVIDER_UNAVAILABLE","A managed envelope-encryption key provider is required.");
  const aad=assertContext(context),generated=await keyProvider.createDataKey({context}),key=generated?.plaintextKey;
  try{
    validateKey(key);
    if(typeof generated.wrappedKey!=="string"||!generated.wrappedKey||typeof generated.keyVersion!=="string"||!generated.keyVersion)throw new BioCoreCryptoError("KEY_ENVELOPE_INVALID","The key provider returned an incomplete key envelope.");
    const nonce=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key,nonce);cipher.setAAD(aad);
    const ciphertext=Buffer.concat([cipher.update(plaintext),cipher.final()]);
    return Object.freeze({format:"ZYNTH-BIOCORE-ENC-v1",algorithm:"A256GCM",nonce:nonce.toString("base64"),ciphertext:ciphertext.toString("base64"),tag:cipher.getAuthTag().toString("base64"),wrappedKey:generated.wrappedKey,keyVersion:generated.keyVersion});
  }finally{if(key instanceof Uint8Array)key.fill(0);aad.fill(0);}
}

export async function decryptBioCoreTemplate({envelope,context,keyProvider}){
  if(!envelope||envelope.format!=="ZYNTH-BIOCORE-ENC-v1"||envelope.algorithm!=="A256GCM"||typeof envelope.nonce!=="string"||typeof envelope.ciphertext!=="string"||typeof envelope.tag!=="string"||typeof envelope.wrappedKey!=="string"||typeof envelope.keyVersion!=="string"||!keyProvider||typeof keyProvider.unwrapDataKey!=="function"){
    throw new BioCoreCryptoError("ENVELOPE_INVALID","Encrypted template envelope is invalid.");
  }
  const aad=assertContext(context),key=await keyProvider.unwrapDataKey({wrappedKey:envelope.wrappedKey,keyVersion:envelope.keyVersion,context});
  try{
    validateKey(key);
    const decipher=createDecipheriv("aes-256-gcm",key,Buffer.from(envelope.nonce,"base64"));decipher.setAAD(aad);decipher.setAuthTag(Buffer.from(envelope.tag,"base64"));
    return new Uint8Array(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext,"base64")),decipher.final()]));
  }catch{throw new BioCoreCryptoError("DECRYPTION_FAILED","Template authentication or decryption failed.");}
  finally{if(key instanceof Uint8Array)key.fill(0);aad.fill(0);}
}
