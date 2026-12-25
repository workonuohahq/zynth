import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  const supabase = await createSupabaseServerClient();
  const { data:{user} } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({error:"Authentication required."},{status:401});
  const body=await req.json().catch(()=>({}));
  const amount=Number(body.amount);
  const strategyId=String(body.strategyId||"");
  if(!strategyId || !Number.isFinite(amount) || amount<=0) return NextResponse.json({error:"Enter a valid investment amount."},{status:400});
  const {data,error}=await supabase.rpc("zynth_create_investment",{p_user_id:user.id,p_strategy_id:strategyId,p_amount:amount});
  if(error) { const message=error.message==="ACTIVE_POSITION_EXISTS"?"You already have an active position in this strategy. Top up the existing position, or fully liquidate it before opening another.":error.message==="STRATEGY_INVESTMENT_PENDING"?"You already have a pending funding request for this strategy. Complete or cancel it before starting another position.":error.message==="STRATEGY_EXIT_PENDING"?"Your full redemption is still awaiting administrator release. You can open a new position after the exit is completed.":error.message; return NextResponse.json({error:message,code:error.message},{status:400}); }
  return NextResponse.json(data);
}