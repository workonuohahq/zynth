/**
 * Active challenge-response component for BioCore liveness.
 * This is a replay-resistance signal, not a substitute for a validated PAD model.
 */
import { randomBytes, randomInt } from "node:crypto";
export class BioCoreActiveChallengeError extends Error{constructor(code,message){super(message);this.name="BioCoreActiveChallengeError";this.code=code;}}
const DIRECTIONS=["turn_left","turn_right"];
export function issueBioCoreTurnChallenge({now=Date.now(),ttlMs=20000}={}){
 if(!Number.isFinite(now)||!Number.isInteger(ttlMs)||ttlMs<5000||ttlMs>30000)throw new BioCoreActiveChallengeError("CHALLENGE_PARAMETERS_INVALID","Challenge expiry parameters are invalid.");
 const first=DIRECTIONS[randomInt(0,2)];
 return Object.freeze({id:randomBytes(16).toString("hex"),nonce:randomBytes(32).toString("base64url"),purpose:"biometric_liveness",issuedAt:now,expiresAt:now+ttlMs,actions:Object.freeze([first,first==="turn_left"?"turn_right":"turn_left"])});
}
function yawFromLandmarks(landmarks){
 if(!Array.isArray(landmarks)||landmarks.length!==5)throw new BioCoreActiveChallengeError("LANDMARKS_INVALID","Five server-derived facial landmarks are required.");
 const [leftEye,rightEye,nose]=landmarks;
 for(const p of [leftEye,rightEye,nose])if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))throw new BioCoreActiveChallengeError("LANDMARKS_INVALID","Facial landmark values are invalid.");
 const eyeDistance=Math.hypot(rightEye.x-leftEye.x,rightEye.y-leftEye.y);
 if(eyeDistance<12)throw new BioCoreActiveChallengeError("LANDMARKS_INVALID","Eye landmark distance is too small.");
 return (nose.x-(leftEye.x+rightEye.x)/2)/eyeDistance;
}
function stateOf(yaw){if(yaw<=-0.16)return "turn_left";if(yaw>=0.16)return "turn_right";if(Math.abs(yaw)<=0.07)return "neutral";return "transition";}
export function verifyBioCoreTurnChallenge({challenge,frames,now=Date.now()}){
 if(!challenge||challenge.purpose!=="biometric_liveness"||typeof challenge.id!=="string"||typeof challenge.nonce!=="string"||!Array.isArray(challenge.actions)||challenge.actions.length!==2||challenge.actions[0]===challenge.actions[1]||challenge.actions.some(a=>!DIRECTIONS.includes(a)))throw new BioCoreActiveChallengeError("CHALLENGE_INVALID","A valid server-issued two-turn challenge is required.");
 if(!Number.isFinite(now)||now>challenge.expiresAt||now<challenge.issuedAt)throw new BioCoreActiveChallengeError("CHALLENGE_EXPIRED","Liveness challenge is outside its validity window.");
 if(!Array.isArray(frames)||frames.length<6||frames.length>12)throw new BioCoreActiveChallengeError("CAPTURE_INVALID","Six to twelve ordered capture frames are required.");
 const states=[];
 for(let i=0;i<frames.length;i++){
  const f=frames[i];
  if(!f||!Number.isFinite(f.capturedAt)||!Number.isFinite(f.faceConfidence)||f.faceConfidence<0.8||f.faceConfidence>1)throw new BioCoreActiveChallengeError("FRAME_INVALID","Capture frame metadata or face confidence is invalid.");
  if(i&&f.capturedAt<=frames[i-1].capturedAt)throw new BioCoreActiveChallengeError("FRAME_ORDER_INVALID","Capture frames must be strictly time-ordered.");
  if(i&&f.capturedAt-frames[0].capturedAt>15000)throw new BioCoreActiveChallengeError("CAPTURE_TOO_LONG","Challenge capture exceeded fifteen seconds.");
  states.push(stateOf(yawFromLandmarks(f.landmarks)));
 }
 const required=["neutral",challenge.actions[0],"neutral",challenge.actions[1],"neutral"];
 let cursor=0,run=0,last=states[0];
 if(last!=="neutral")throw new BioCoreActiveChallengeError("INITIAL_POSE_INVALID","Capture must begin facing forward.");
 for(let i=0;i<states.length;i++){
  const s=states[i];
  if(s===required[cursor]){run++;if(run>=2){cursor++;run=0;if(cursor===required.length)break;}}
  else if(s==="transition"){run=0;}
  else if(s===last){run=0;}
  else{last=s;run=0;}
 }
 if(cursor!==required.length)throw new BioCoreActiveChallengeError("CHALLENGE_RESPONSE_FAILED","The requested head-turn sequence was not completed.");
 return Object.freeze({passed:true,challengeId:challenge.id,completedActions:Object.freeze([...challenge.actions]),frameCount:frames.length});
}
export function createBioCoreActiveLivenessAdapter({padModel}){
 if(typeof padModel!=="function")throw new BioCoreActiveChallengeError("PAD_MODEL_REQUIRED","A validated server-side presentation-attack detector is required.");
 return async ({frames,challenge,now=Date.now()})=>{
  const active=verifyBioCoreTurnChallenge({frames,challenge,now});
  const pad=await padModel({frames,challenge});
  if(!pad||pad.spoof!==false||!Number.isFinite(pad.confidence)||pad.confidence<0.8||pad.confidence>1)return {live:false,confidence:0,reason:"PAD_REJECTED"};
  return Object.freeze({live:true,confidence:Math.min(active.passed?1:0,pad.confidence),activeChallenge:active});
 };
}
