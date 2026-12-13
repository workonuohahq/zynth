/**
 * Hard-disabled BioCore release policy. Environment variables cannot activate
 * biometric processing or consent collection; a future reviewed release must
 * change this source only after every privacy, security and model gate passes.
 */
export const BIOCORE_ENABLED = false;
export const BIOCORE_INFERENCE_ENABLED = false;
export const BIOCORE_CONSENT_FLOW_ENABLED = false;

export function getBioCoreStatus() {
  return Object.freeze({
    enabled: false,
    enrollmentEnabled: false,
    verificationEnabled: false,
    inferenceEnabled: false,
    consentFlowEnabled: BIOCORE_CONSENT_FLOW_ENABLED,
    release: "disabled"
  });
}

export function getBioCoreUnavailablePayload() {
  return Object.freeze({
    error: "BIOCORE_UNAVAILABLE",
    message: "Biometric verification is not currently available."
  });
}
