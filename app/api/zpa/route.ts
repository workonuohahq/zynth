import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(){
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)return NextResponse.json({error:"Authentication required."},{status:401});

  const [{data,error},{data:leadData,error:leadError},{data:salaryData,error:salaryError}] = await Promise.all([
    supabase.rpc("zynth_zpa_dashboard",{p_user_id:user.id}),
    supabase.rpc("zynth_zpa_lead_summary",{p_user_id:user.id}),
    supabase.rpc("zynth_zpa_salary_dashboard",{p_user_id:user.id})
  ]);
  if(error)return NextResponse.json({error:error.message},{status:403});
  if(leadError)return NextResponse.json({error:"Unable to load your Lead ZPA assignment."},{status:500});
  if(salaryError)return NextResponse.json({error:"Unable to load your salary cycle."},{status:500});
  return NextResponse.json({...data,lead:leadData||null,salary:salaryData||null});
}

export async function POST(req:Request){
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)return NextResponse.json({error:"Authentication required."},{status:401});
  const body=await req.json().catch(()=>({}));
  const code=String(body.code||"").trim();
  if(!code)return NextResponse.json({error:"ZPA code is required."},{status:400});
  const {data,error}=await supabase.rpc("zynth_zpa_claim_code",{p_user_id:user.id,p_code:code});
  if(error)return NextResponse.json({error:error.message},{status:400});
  return NextResponse.json(data);
}
