import {NextResponse} from "next/server";
import {getAdminContext} from "@/lib/admin/auth";

export async function GET(){
 try{
  const {supabase,user}=await getAdminContext();if(!user)return NextResponse.json({error:"Administrator access required."},{status:403});
  const {data,error}=await supabase.rpc("admin_list_deposit_boost_campaigns",{p_admin_user_id:user.id});
  if(error)return NextResponse.json({error:"Unable to load Deposit Boost campaigns.",code:error.message},{status:503});
  return NextResponse.json({campaigns:data||[]});
 }catch{return NextResponse.json({error:"Unable to load Deposit Boost campaigns."},{status:500});}
}
export async function PATCH(request:Request){
 try{
  const {supabase,user}=await getAdminContext();if(!user)return NextResponse.json({error:"Administrator access required."},{status:403});
  const b=await request.json();
  const pct=Number(b.bonusPct),min=Number(b.minDeposit||0),cap=b.maxBonus===""||b.maxBonus==null?null:Number(b.maxBonus);
  const max=b.maxRedemptions===""||b.maxRedemptions==null?null:Number(b.maxRedemptions);
  const per=Number(b.perUserLimit||1);
  if(!Number.isFinite(pct)||pct<=0||pct>100||!Number.isFinite(min)||min<0||(cap!==null&&(!Number.isFinite(cap)||cap<=0))||(max!==null&&(!Number.isInteger(max)||max<=0))||!Number.isInteger(per)||per<=0)
   return NextResponse.json({error:"Check the percentage, minimum, cap and redemption limits."},{status:400});
  const {data,error}=await supabase.rpc("admin_save_deposit_boost_campaign",{
   p_admin_user_id:user.id,p_id:b.id||null,p_name:String(b.name||""),p_code:String(b.code||"").trim().toUpperCase(),
   p_bonus_pct:pct,p_min_deposit:min,p_max_bonus:cap,p_max_redemptions:max,p_per_user_limit:per,
   p_eligibility:String(b.eligibility||"all"),p_starts_at:b.startsAt||null,p_ends_at:b.endsAt||null,p_enabled:Boolean(b.enabled)
  });
  if(error)return NextResponse.json({error:error.message.includes("duplicate key")?"That promotion code is already in use.":error.message,code:error.message},{status:400});
  return NextResponse.json({campaign:data});
 }catch{return NextResponse.json({error:"Unable to save Deposit Boost campaign."},{status:500});}
}