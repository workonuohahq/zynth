import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";

const messages: Record<string,string> = {
  AUTHENTICATION_REQUIRED:"Authentication required.",
  PIN_NOT_SET:"Set your withdrawal PIN in Security Center before managing payout accounts.",
  INVALID_PIN:"Incorrect withdrawal PIN.",
  PIN_LOCKED:"Withdrawal PIN is temporarily locked after too many failed attempts. Try again later.",
  INVALID_BENEFICIARY:"Enter a valid bank name, 10-digit account number and account name.",
  BENEFICIARY_ALREADY_EXISTS:"That payout account is already saved.",
  BENEFICIARY_REQUIRED:"Select a payout account.",
  BENEFICIARY_NOT_FOUND:"That payout account could not be found.",
  BENEFICIARY_HAS_PENDING_WITHDRAWAL:"This payout account is attached to an active withdrawal and cannot be changed or removed yet.",
  INVALID_BENEFICIARY_ACTION:"Invalid payout account action."
};

function errorResponse(code:string, fallback:string) {
  const status = code === "PIN_LOCKED" ? 429 : code === "BENEFICIARY_NOT_FOUND" ? 404 : code === "BENEFICIARY_ALREADY_EXISTS" ? 409 : 400;
  return NextResponse.json({ok:false,code,error:messages[code] || fallback},{status});
}

async function manage(request:Request, action:"add"|"update"|"remove") {
  const body=await request.json();
  const pin=String(body?.pin||"").trim();
  if(!/^\d{6}$/.test(pin)) return NextResponse.json({ok:false,code:"PIN_MUST_BE_6_DIGITS",error:"Enter your 6-digit withdrawal PIN."},{status:400});
  const client=await createSupabaseServerClient();
  const {data:{user}}=await client.auth.getUser();
  if(!user)return NextResponse.json({error:"Authentication required."},{status:401});

  const bankName=String(body?.bankName||"").trim();
  const accountNumber=String(body?.accountNumber||"").replace(/\D/g,"");
  const accountName=String(body?.accountName||"").trim();
  const beneficiaryId=body?.beneficiaryId ? String(body.beneficiaryId) : null;
  if(action!=="remove" && (!bankName || !/^[0-9]{10}$/.test(accountNumber) || !accountName)) {
    return errorResponse("INVALID_BENEFICIARY","Enter valid payout account details.");
  }
  if(action!=="add" && !beneficiaryId) return errorResponse("BENEFICIARY_REQUIRED","Select a payout account.");

  const {data,error}=await client.rpc("zynth_manage_withdrawal_beneficiary",{
    p_action:action,p_pin:pin,p_beneficiary_id:beneficiaryId,
    p_bank_name:action==="remove"?null:bankName,
    p_account_number:action==="remove"?null:accountNumber,
    p_account_name:action==="remove"?null:accountName
  });
  if(error) {
    const code=String(error.message||"").split(":")[0].trim();
    return errorResponse(code,"Unable to manage payout account.");
  }
  if(data?.ok===false) return errorResponse(String(data.code||"INVALID_PIN"),"Payout account security verification failed.");

  if(action==="remove") return NextResponse.json({ok:true,beneficiary_id:data.beneficiary_id,deleted:true});
  const {data:beneficiary,error:readError}=await client.from("withdrawal_beneficiaries")
    .select("id,bank_name,account_number,account_name,is_verified,is_default,created_at,security_locked_until")
    .eq("user_id",user.id).eq("id",data?.beneficiary_id).eq("is_active",true).single();
  if(readError) return NextResponse.json({ok:false,error:"Account saved, but its updated details could not be reloaded. Refresh the page."},{status:500});
  return NextResponse.json({ok:true,beneficiary,security_locked_until:data.security_locked_until});
}

export async function GET(){
 try{
  const client=await createSupabaseServerClient();
  const {data:{user}}=await client.auth.getUser();
  if(!user)return NextResponse.json({error:"Authentication required."},{status:401});
  const {data,error}=await client.from("withdrawal_beneficiaries")
    .select("id,bank_name,account_number,account_name,is_verified,is_default,created_at,security_locked_until")
    .eq("user_id",user.id).eq("is_active",true)
    .order("is_default",{ascending:false}).order("created_at",{ascending:false});
  if(error)throw error;
  return NextResponse.json({beneficiaries:data||[]});
 }catch{return NextResponse.json({error:"Unable to load payout accounts."},{status:500});}
}

export async function POST(request:Request){
 try{return await manage(request,"add");}
 catch{return NextResponse.json({ok:false,error:"Unable to save payout account."},{status:500});}
}
export async function PATCH(request:Request){
 try{return await manage(request,"update");}
 catch{return NextResponse.json({ok:false,error:"Unable to update payout account."},{status:500});}
}
export async function DELETE(request:Request){
 try{return await manage(request,"remove");}
 catch{return NextResponse.json({ok:false,error:"Unable to remove payout account."},{status:500});}
}
