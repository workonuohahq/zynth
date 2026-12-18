import test from "node:test";
import assert from "node:assert/strict";
import { constantTimeEqual } from "../../lib/security-utils.ts";
import { isAllowedPushEndpoint } from "../../lib/push-endpoint.ts";

test("constantTimeEqual accepts only exact non-empty secrets",()=>{
  assert.equal(constantTimeEqual("secret-value","secret-value"),true);
  assert.equal(constantTimeEqual("secret-value","secret-value-2"),false);
  assert.equal(constantTimeEqual("",""),false);
  assert.equal(constantTimeEqual(undefined,"secret-value"),false);
  assert.equal(constantTimeEqual("secret-value",null),false);
});
test("push endpoint allowlist accepts supported providers",()=>{
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/token"),true);
  assert.equal(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/token"),true);
  assert.equal(isAllowedPushEndpoint("https://web.push.apple.com/QWERTY"),true);
  assert.equal(isAllowedPushEndpoint("https://wns2-example.notify.windows.com/w/"),true);
});
test("push endpoint allowlist rejects SSRF and lookalike destinations",()=>{
  assert.equal(isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/token"),false);
  assert.equal(isAllowedPushEndpoint("https://127.0.0.1/admin"),false);
  assert.equal(isAllowedPushEndpoint("https://169.254.169.254/latest/meta-data"),false);
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com.attacker.example/send"),false);
  assert.equal(isAllowedPushEndpoint("https://user@fcm.googleapis.com/fcm/send/token"),false);
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com:8443/fcm/send/token"),false);
  assert.equal(isAllowedPushEndpoint("not-a-url"),false);
});

import { createHmac } from "node:crypto";
import { normalizeNowStatus, sortObject, verifyNowPaymentsSignature } from "../../lib/nowpayments-security.ts";

test("NOWPayments signatures use recursively sorted JSON and SHA-512 HMAC",()=>{
  const secret="test-only-zynth-ipn-secret";
  const payload={z:1,nested:{z:2,a:1},a:"value"};
  const signature=createHmac("sha512",secret).update(JSON.stringify(sortObject(payload))).digest("hex");
  assert.equal(verifyNowPaymentsSignature(payload,signature,secret),true);
  assert.equal(verifyNowPaymentsSignature(payload,signature.toUpperCase(),secret),true);
  assert.equal(verifyNowPaymentsSignature({...payload,a:"tampered"},signature,secret),false);
  assert.equal(verifyNowPaymentsSignature(payload,signature,"wrong-secret"),false);
  assert.equal(verifyNowPaymentsSignature(payload,"not-a-signature",secret),false);
  assert.equal(verifyNowPaymentsSignature(payload,"",secret),false);
});

test("NOWPayments status normalization rejects unknown provider states",()=>{
  for(const status of ["waiting","confirming","confirmed","finished","failed","expired","refunded","partially_paid","sending"]){
    assert.equal(normalizeNowStatus(status),status);
  }
  assert.equal(normalizeNowStatus("unexpected-provider-state"),"unknown");
  assert.equal(normalizeNowStatus(""),"unknown");
  assert.equal(normalizeNowStatus(" FINISHED "),"finished");
});

test("NOWPayments object sorting preserves array order while sorting nested keys",()=>{
  assert.deepEqual(sortObject({z:1,a:{y:2,x:1},items:[{z:1,a:2},{b:1,a:2}]}),{
    a:{x:1,y:2},items:[{a:2,z:1},{a:2,b:1}],z:1
  });
});
