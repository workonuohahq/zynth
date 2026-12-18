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
