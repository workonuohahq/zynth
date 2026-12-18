import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin/auth";

async function adminClient(){ return getAdminContext(); }

export async function GET(request:Request){
  try{
    const {supabase,user}=await adminClient();
    if(!user)return NextResponse.json({error:"Admin authorization required."},{status:403});
    const url=new URL(request.url);
    const segment=url.searchParams.get("segment")==="members"?"members":"investors";
    const {data,error}=await supabase.rpc(segment==="members"?"admin_members_list":"admin_users_list",{
      p_search:url.searchParams.get("q")||null,
      p_status:url.searchParams.get("status")||null,
      p_kyc:url.searchParams.get("kyc")||null,
      p_limit:Math.min(Number(url.searchParams.get("limit")||50),100),
      p_offset:Math.max(Number(url.searchParams.get("offset")||0),0)
    });
    if(error)throw error;
    const payload=data||{total:0,items:[]};
    const ids=(payload.items||[]).map((x:any)=>x.id);
    let rolesByUser:any={};
    if(ids.length){
      const rr=await supabase.rpc("zynth_admin_user_roles_map",{p_admin_id:user.id,p_user_ids:ids});
      if(rr.error)throw rr.error;
      rolesByUser=rr.data||{};
    }
    return NextResponse.json({
      ...payload,
      items:(payload.items||[]).map((x:any)=>({
        ...x,
        kycVerified:Boolean(x.kyc_verified),
        roles:rolesByUser[x.id]||[]
      }))
    });
  }catch(error){
    console.error(error);
    return NextResponse.json({error:"Unable to load users."},{status:500});
  }
}
