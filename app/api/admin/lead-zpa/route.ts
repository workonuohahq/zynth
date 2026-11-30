import {NextResponse} from "next/server";
import {getAdminContext} from "@/lib/admin/auth";

export async function GET(){
  try{
    const {supabase,user}=await getAdminContext();
    if(!user)return NextResponse.json({error:"Admin authorization required."},{status:403});
    const {data,error}=await supabase.rpc("zynth_admin_lead_zpa_dashboard",{p_admin_id:user.id});
    if(error)throw error;
    return NextResponse.json(data||{});
  }catch(error){
    console.error(error);
    return NextResponse.json({error:"Unable to load Lead ZPA management."},{status:500});
  }
}

export async function POST(req:Request){
  try{
    const {supabase,user}=await getAdminContext();
    if(!user)return NextResponse.json({error:"Admin authorization required."},{status:403});
    const body=await req.json().catch(()=>({}));
    let data:any,error:any;
    if(body.action==="appoint"){
      const userId=String(body.user_id||"");
      if(!userId)return NextResponse.json({error:"Choose an existing ZPA."},{status:400});
      ({data,error}=await supabase.rpc("zynth_admin_lead_zpa_appoint",{p_admin_id:user.id,p_user_id:userId}));
    }else if(body.action==="revoke"){
      const userId=String(body.user_id||"");
      if(!userId)return NextResponse.json({error:"Lead ZPA account is required."},{status:400});
      ({data,error}=await supabase.rpc("zynth_admin_lead_zpa_revoke",{p_admin_id:user.id,p_user_id:userId}));
    }else if(body.action==="reassign"){
      const zpaId=String(body.zpa_id||""),leadId=String(body.lead_zpa_id||"");
      if(!zpaId||!leadId)return NextResponse.json({error:"Choose both a ZPA and a Lead ZPA."},{status:400});
      ({data,error}=await supabase.rpc("zynth_admin_lead_zpa_reassign",{p_admin_id:user.id,p_zpa_id:zpaId,p_lead_zpa_id:leadId}));
    }else{
      return NextResponse.json({error:"Unsupported Lead ZPA action."},{status:400});
    }
    if(error)return NextResponse.json({error:error.message},{status:400});
    return NextResponse.json(data||{ok:true});
  }catch(error){
    console.error(error);
    return NextResponse.json({error:"Unable to update Lead ZPA management."},{status:500});
  }
}
