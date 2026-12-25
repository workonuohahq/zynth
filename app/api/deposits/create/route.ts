import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
export async function POST(request: Request) {
 try {
  const body=await request.json(); const amount=Number(body?.amount); const method=String(body?.method||"manual");
  const strategyId=body?.strategyId?String(body.strategyId):null; const bonusCode=String(body?.bonusCode||"").trim();
  if(!Number.isFinite(amount)||amount<=0)return NextResponse.json({error:"Enter a valid amount."},{status:400});
  const client=await createSupabaseServerClient(); const {data:{user}}=await client.auth.getUser();
  if(!user)return NextResponse.json({error:"Authentication required."},{status:401});
  const {data,error}=await client.rpc("create_deposit_request_with_boost",{p_user_id:user.id,p_amount:amount,p_method:method,p_strategy_id:strategyId,p_bonus_code:bonusCode});
  if(error){
   const messages:Record<string,string>={BOOST_CODE_INVALID_OR_EXPIRED:"That Deposit Boost code is invalid, inactive or expired.",BOOST_MINIMUM_NOT_MET:"This promotion requires a higher qualifying deposit.",BOOST_NOT_ELIGIBLE:"This promotion does not apply to this allocation.",BOOST_LIMIT_REACHED:"This promotion has reached its redemption limit.",BOOST_ALREADY_USED:"You have already used this promotion the maximum number of times.",BOOST_EXCEEDS_STRATEGY_MAXIMUM:"This promotion would exceed the strategy maximum allocation. Choose a smaller amount or another promotion.",STRATEGY_CAPACITY_REACHED:"There is not enough remaining strategy capacity for this bonus."};
   const known=/BELOW_MINIMUM|BELOW_MINIMUM_INVESTMENT|ABOVE_MAXIMUM_INVESTMENT|STRATEGY_UNAVAILABLE|INVALID_AMOUNT|INVALID_METHOD|DEPOSITS_DISABLED|AUTHORIZATION|PENDING_DEPOSIT_EXISTS|PENDING_WITHDRAWAL_EXISTS|ACCOUNT_RESTRICTED|ACTIVE_POSITION_EXISTS|STRATEGY_EXIT_PENDING|BOOST_/.test(error.message);
   return NextResponse.json({error:messages[error.message]||error.message||"Unable to start the payment request.",code:error.message},{status:known?400:503});
  }
  return NextResponse.json({ok:true,request:data});
 }catch(error){console.error(error);return NextResponse.json({error:"Unable to start the payment request."},{status:500});}
}