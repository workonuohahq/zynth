import { createHmac, timingSafeEqual } from "node:crypto";

export function sortObject(value:any):any{
  if(Array.isArray(value))return value.map(sortObject);
  if(value&&typeof value==="object")return Object.keys(value).sort().reduce((out,key)=>{out[key]=sortObject(value[key]);return out},{} as any);
  return value;
}

export function verifyNowPaymentsSignature(payload:any,signature:string,secret:string):boolean{
  const supplied=String(signature||"").trim();
  if(!/^[a-f0-9]{128}$/i.test(supplied))return false;
  const expected=createHmac("sha512",secret).update(JSON.stringify(sortObject(payload))).digest();
  const actual=Buffer.from(supplied,"hex");
  return actual.length===expected.length&&timingSafeEqual(actual,expected);
}

export function normalizeNowStatus(status:string):string{
  const s=String(status||"").trim().toLowerCase();
  return ["waiting","confirming","confirmed","finished","failed","expired","refunded","partially_paid","sending"].includes(s)?s:"unknown";
}
