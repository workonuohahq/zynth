import test from "node:test";
import assert from "node:assert/strict";
import {BIOCORE_ENABLED,BIOCORE_INFERENCE_ENABLED,BIOCORE_CONSENT_FLOW_ENABLED,getBioCoreStatus,getBioCoreUnavailablePayload} from "../../lib/biocore/policy.mjs";

test("BioCore, inference and consent collection are hard-disabled",()=>{assert.equal(BIOCORE_ENABLED,false);assert.equal(BIOCORE_INFERENCE_ENABLED,false);assert.equal(BIOCORE_CONSENT_FLOW_ENABLED,false);});
test("status never advertises biometric capabilities or consent collection as enabled",()=>{assert.deepEqual(getBioCoreStatus(),{enabled:false,enrollmentEnabled:false,verificationEnabled:false,inferenceEnabled:false,consentFlowEnabled:false,release:"disabled"});});
test("unavailable response is generic",()=>{const p=getBioCoreUnavailablePayload();assert.equal(p.error,"BIOCORE_UNAVAILABLE");assert.equal(p.message,"Biometric verification is not currently available.");assert.equal(JSON.stringify(p).includes("model"),false);});
