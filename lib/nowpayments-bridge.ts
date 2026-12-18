import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from "@/lib/supabase/config";

export type NowPaymentsBridgeResult<T=any> = {
  data: T | null;
  error: string | null;
  code: string | null;
};

export async function nowPaymentsBridge<T=any>(
  action: "config" | "reconciliation_candidates" | "process_ipn" | "record_payment",
  payload: Record<string,unknown> = {}
): Promise<NowPaymentsBridgeResult<T>> {
  const runtimeSecret=process.env.ZYNTH_NOWPAYMENTS_RECONCILE_SECRET?.trim();
  if(!runtimeSecret||!SUPABASE_URL||!SUPABASE_PUBLISHABLE_KEY){
    return {data:null,error:"Payment runtime is not configured.",code:"BRIDGE_NOT_CONFIGURED"};
  }
  try{
    const response=await fetch(SUPABASE_URL+"/functions/v1/zynth-nowpayments-bridge",{
      method:"POST",
      headers:{
        "content-type":"application/json",
        apikey:SUPABASE_PUBLISHABLE_KEY,
        "x-zynth-runtime-secret":runtimeSecret
      },
      body:JSON.stringify({action,...payload}),
      cache:"no-store"
    });
    const result=await response.json().catch(()=>({}));
    if(!response.ok||result?.ok!==true){
      return {
        data:null,
        error:String(result?.error||"Payment bridge request failed."),
        code:String(result?.code||response.status||"BRIDGE_FAILED")
      };
    }
    return {data:(result.data??null) as T,error:null,code:null};
  }catch(error:any){
    return {data:null,error:String(error?.message||"Payment bridge unavailable."),code:"BRIDGE_UNAVAILABLE"};
  }
}
