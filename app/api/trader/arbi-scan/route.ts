import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {runXrpArbitrageScan} from "@/lib/trader/arbi-scan";

export const dynamic="force-dynamic";
export const revalidate=0;

export async function GET(){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return NextResponse.json({error:"Authentication required."},{status:401});
 const [{data:account},{data:hasTrader,error:roleError},{data:hasAdmin}]=await Promise.all([
  supabase.from("users").select("account_status").eq("id",user.id).maybeSingle(),
  supabase.rpc("zynth_has_role",{p_user_id:user.id,p_role_key:"trader"}),
  supabase.rpc("zynth_has_role",{p_user_id:user.id,p_role_key:"admin"})
 ]);
 if(account?.account_status!=="active"||roleError||(!hasTrader&&!hasAdmin))return NextResponse.json({error:"Trader access required."},{status:403});
 try{
  const scan=await runXrpArbitrageScan();
  return NextResponse.json(scan,{headers:{"Cache-Control":"private, no-store, max-age=0"}});
 }catch(error:any){
  console.error("[ZYNTH_ARBI_SCAN_FAILED]",String(error?.message||error).slice(0,500));
  return NextResponse.json({error:"XRP market scan is temporarily unavailable."},{status:502});
 }
}
