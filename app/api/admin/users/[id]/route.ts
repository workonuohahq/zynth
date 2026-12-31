import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin/auth";

async function getAdmin(){ return getAdminContext(); }

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
  try{
    const {id}=await params;
    const {supabase,user}=await getAdmin();
    if(!user)return NextResponse.json({error:"Admin authorization required."},{status:403});
    const {data,error}=await supabase.rpc("admin_get_user_detail",{p_admin_user_id:user.id,p_user_id:id});
    if(error)throw error;
    const [roles,catalog]=await Promise.all([
      supabase.rpc("zynth_admin_get_user_roles",{p_admin_id:user.id,p_user_id:id}),
      supabase.rpc("zynth_admin_role_catalog",{p_admin_id:user.id})
    ]);
    if(roles.error)throw roles.error;
    if(catalog.error)throw catalog.error;
    const lineage=await supabase.rpc("zynth_admin_referral_lineage",{p_admin_id:user.id,p_user_ids:[id]});
    if(lineage.error)throw lineage.error;
    const isProtectedAdmin=id==="22b36cb5-eada-4078-8458-c3abe80fb0cd";
    return NextResponse.json({...data,roles:roles.data||[],role_catalog:catalog.data||[],
      referral_lineage:lineage.data?.[id]||null,isProtectedAdmin});
  }catch(error){
    console.error(error);
    return NextResponse.json({error:"Unable to load this user."},{status:500});
  }
}

export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}){
  try{
    const {id}=await params;
    const {supabase,user}=await getAdmin();
    if(!user)return NextResponse.json({error:"Admin authorization required."},{status:403});
    const body=await request.json();
    let data:any,error:any;
    if(body.action==="profile"){
      ({data,error}=await supabase.rpc("admin_update_user",{p_admin_user_id:user.id,p_user_id:id,p_full_name:String(body.full_name||""),p_kyc_verified:Boolean(body.kyc_verified)}));
    }else if(body.action==="status"){
      ({data,error}=await supabase.rpc("admin_set_user_status",{p_admin_user_id:user.id,p_user_id:id,p_status:String(body.status),p_reason:String(body.reason||"")}));
    }else if(body.action==="roles"){
      const roles=Array.isArray(body.roles)?body.roles.map((x:any)=>String(x).trim().toLowerCase()).filter(Boolean):[];
      ({data,error}=await supabase.rpc("zynth_admin_set_user_roles",{p_admin_id:user.id,p_user_id:id,p_role_keys:roles}));
    }else if(body.action==="wallet"){
      ({data,error}=await supabase.rpc("admin_adjust_wallet",{p_admin_user_id:user.id,p_user_id:id,p_direction:String(body.direction),p_amount:Number(body.amount),p_reason:String(body.reason||"")}));
    }else if(body.action==="note"){
      ({data,error}=await supabase.rpc("admin_add_user_note",{p_admin_user_id:user.id,p_user_id:id,p_note:String(body.note||"")}));
    }else if(body.action==="password"){
      const currentAdminPassword=String(body.currentAdminPassword||"");
      const newPassword=String(body.newPassword||"");
      if(!currentAdminPassword||!newPassword){
        return NextResponse.json({error:"Administrator password and new password are required."},{status:400});
      }
      const result=await supabase.functions.invoke("admin-change-user-password",{
        body:{targetUserId:id,currentAdminPassword,newPassword}
      });
      if(result.error){
        return NextResponse.json({error:result.data?.error||"Password management service unavailable."},{status:result.error.status||502});
      }
      if(result.data?.error){
        return NextResponse.json({error:result.data.error},{status:400});
      }
      return NextResponse.json(result.data||{ok:true});
    }else{
      return NextResponse.json({error:"Unsupported user action."},{status:400});
    }
    if(error){
      const code=String(error.message||"");
      return NextResponse.json({error:error.message,code},{status:400});
    }
    return NextResponse.json(data||{ok:true});
  }catch(error){
    console.error(error);
    return NextResponse.json({error:"Unable to update this user."},{status:500});
  }
}
