import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
export async function POST(req:Request){
 try{
  const s=await createSupabaseServerClient();const{data:{user}}=await s.auth.getUser();if(!user)return NextResponse.json({error:"Authentication required."},{status:401});
  const b=await req.json().catch(()=>({}));const investmentId=String(b.investmentId||"");const amount=Number(b.amount);const method=String(b.method||"manual");const bonusCode=String(b.bonusCode||"").trim();
  if(!investmentId||!Number.isFinite(amount)||amount<=0)return NextResponse.json({error:"Enter a valid top-up amount."},{status:400});
  const{data,error}=await s.rpc("create_topup_deposit_request_with_boost",{p_user_id:user.id,p_investment_id:investmentId,p_amount:amount,p_method:method,p_bonus_code:bonusCode});
  if(error){const messages:Record<string,string>={BOOST_CODE_INVALID_OR_EXPIRED:"That Deposit Boost code is invalid, inactive or expired.",BOOST_MINIMUM_NOT_MET:"This promotion requires a higher qualifying deposit.",BOOST_NOT_ELIGIBLE:"This promotion does not apply to top-ups.",BOOST_LIMIT_REACHED:"This promotion has reached its redemption limit.",BOOST_ALREADY_USED:"You have already used this promotion the maximum number of times.",BOOST_EXCEEDS_STRATEGY_MAXIMUM:"This promotion would exceed the strategy maximum allocation. Choose a smaller top-up or another promotion.",STRATEGY_CAPACITY_REACHED:"There is not enough remaining strategy capacity for this bonus."};return NextResponse.json({error:messages[error.message]||error.message,code:error.message},{status:400});}
  return NextResponse.json({ok:true,request:data});
 }catch{return NextResponse.json({error:"Unable to start top-up funding."},{status:500});}
}