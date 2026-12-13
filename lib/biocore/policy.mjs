/**
 * Hard-disabled BioCore release policy. Environment variables cannot activate
 * biometric processing; a future reviewed release must change this source.
 */
export const BIOCORE_ENABLED = false;
export const BIOCORE_INFERENCE_ENABLED = false;
export function getBioCoreStatus() {
  return Object.freeze({ enabled:false, enrollmentEnabled:false, verificationEnabled:false, inferenceEnabled:false, release:"disabled" });
}
export function getBioCoreUnavailablePayload() {
  return Object.freeze({ error:"BIOCORE_UNAVAILABLE", message:"Biometric verification is not currently available." });
}
