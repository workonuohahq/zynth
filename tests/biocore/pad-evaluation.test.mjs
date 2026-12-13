import test from "node:test";
import assert from "node:assert/strict";
import { evaluateBioCorePadOutcomes, BioCorePadEvaluationError } from "../../lib/biocore/pad-evaluation.mjs";

test("reports APCER and BPCER overall and by attack instrument",()=>{
 const report=evaluateBioCorePadOutcomes([
  {truth:"attack",attackType:"print",decision:"live"},
  {truth:"attack",attackType:"print",decision:"spoof"},
  {truth:"attack",attackType:"replay",decision:"spoof"},
  {truth:"bona_fide",decision:"live"},
  {truth:"bona_fide",decision:"spoof"}
 ]);
 assert.equal(report.attackPresentationClassificationErrorRate,1/3);
 assert.equal(report.bonaFidePresentationClassificationErrorRate,1/2);
 assert.equal(report.byAttackType.print.apcer,1/2);
});
test("refuses incomplete or unlabelled attack evaluations",()=>{
 assert.throws(()=>evaluateBioCorePadOutcomes([{truth:"bona_fide",decision:"live"}]),e=>e.code==="PAD_CLASSES_INCOMPLETE");
 assert.throws(()=>evaluateBioCorePadOutcomes([{truth:"attack",decision:"live"}]),e=>e.code==="PAD_ATTACK_TYPE_REQUIRED");
});
