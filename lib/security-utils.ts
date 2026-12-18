import { timingSafeEqual } from "node:crypto";
export function constantTimeEqual(expected:string|null|undefined,supplied:string|null|undefined):boolean{
  if(typeof expected!=="string"||expected.length===0||typeof supplied!=="string"||supplied.length===0)return false;
  const a=Buffer.from(expected,"utf8");const b=Buffer.from(supplied,"utf8");
  return a.length===b.length&&timingSafeEqual(a,b);
}
