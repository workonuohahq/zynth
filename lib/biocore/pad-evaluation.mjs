/**
 * Evaluation metrics for a PAD adapter's held-out presentation-attack tests.
 * This module scores supplied, adjudicated test outcomes; it is not itself a PAD model.
 */
export class BioCorePadEvaluationError extends Error {
  constructor(code,message){super(message);this.name="BioCorePadEvaluationError";this.code=code;}
}
export function evaluateBioCorePadOutcomes(outcomes){
  if(!Array.isArray(outcomes)||outcomes.length===0)throw new BioCorePadEvaluationError("PAD_DATASET_EMPTY","Held-out PAD outcomes are required.");
  const attacks=new Map();let attackTotal=0,attackAccepted=0,bonaFideTotal=0,bonaFideRejected=0;
  for(const item of outcomes){
    if(!item||!["bona_fide","attack"].includes(item.truth)||!["live","spoof"].includes(item.decision))throw new BioCorePadEvaluationError("PAD_OUTCOME_INVALID","Each outcome needs an adjudicated truth and a model decision.");
    if(item.truth==="attack"){
      if(typeof item.attackType!=="string"||!item.attackType.trim())throw new BioCorePadEvaluationError("PAD_ATTACK_TYPE_REQUIRED","Every attack sample must identify its attack instrument type.");
      attackTotal++;if(item.decision==="live")attackAccepted++;
      const entry=attacks.get(item.attackType)||{samples:0,acceptedAsLive:0};
      entry.samples++;if(item.decision==="live")entry.acceptedAsLive++;attacks.set(item.attackType,entry);
    }else{bonaFideTotal++;if(item.decision==="spoof")bonaFideRejected++;}
  }
  if(attackTotal===0||bonaFideTotal===0)throw new BioCorePadEvaluationError("PAD_CLASSES_INCOMPLETE","Both bona-fide and attack samples are required.");
  const byAttackType=Object.fromEntries([...attacks.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([type,v])=>[type,{...v,apcer:v.acceptedAsLive/v.samples}]));
  return Object.freeze({
    sampleCount:outcomes.length,
    attackPresentationClassificationErrorRate:attackAccepted/attackTotal,
    bonaFidePresentationClassificationErrorRate:bonaFideRejected/bonaFideTotal,
    attackSamples:attackTotal,bonaFideSamples:bonaFideTotal,
    byAttackType:Object.freeze(byAttackType),
    warning:"Descriptive metrics only. Confidence intervals, adequate sample sizes, unseen attack instruments, device strata and independent review are required before release."
  });
}
