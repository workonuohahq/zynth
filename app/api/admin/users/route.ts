import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin/auth";

async function adminClient(){ return getAdminContext(); }

export async function GET(request:Request){
  try{
    const {supabase,user}=await adminClient();
    if(!user)return NextResponse.json({error:"Admin authorization required."},{status:403});
    const url=new URL(request.url);
    const segment=url.searchParams.get("segment")||"investors";
    const limit=Math.min(Math.max(Number(url.searchParams.get("limit")||50),1),100);
    const offset=Math.max(Number(url.searchParams.get("offset")||0),0);
    const search=(url.searchParams.get("q")||"").trim().toLowerCase();
    const status=url.searchParams.get("status")||"";

    if(segment==="zpas"||segment==="lead-zpas"){
      const rpcName=segment==="zpas"?"zynth_admin_zpa_dashboard":"zynth_admin_lead_zpa_dashboard";
      const {data,error}=await supabase.rpc(rpcName,{p_admin_id:user.id});
      if(error)throw error;
      const source=segment==="zpas"?(data?.zpas||[]):(data?.leads||[]);
      const ids=source.map((x:any)=>x.id).filter(Boolean);
      let rolesByUser:any={};
      if(ids.length){
        const rr=await supabase.rpc("zynth_admin_user_roles_map",{p_admin_id:user.id,p_user_ids:ids});
        if(rr.error)throw rr.error;
        rolesByUser=rr.data||{};
      }
      const lineageResult=ids.length?await supabase.rpc("zynth_admin_referral_lineage",{p_admin_id:user.id,p_user_ids:ids}):{data:{},error:null};
      if(lineageResult.error)throw lineageResult.error;
      const lineageByUser=lineageResult.data||{};
      let items=source.map((x:any)=>({
        ...x,full_name:x.full_name||x.name||null,email:x.email||null,
        created_at:x.created_at||x.appointed_at||null,roles:rolesByUser[x.id]||[],
        referral_lineage:lineageByUser[x.id]||null
      }));
      items=items.filter((x:any)=>{
        const keys=(x.roles||[]).map((r:any)=>String(r.key||"").toLowerCase());
        return segment==="zpas"?keys.includes("zpa")&&!keys.includes("lead_zpa"):keys.includes("lead_zpa");
      });
      if(status)items=items.filter((x:any)=>String(x.account_status||"").toLowerCase()===status.toLowerCase());
      if(search)items=items.filter((x:any)=>[x.full_name,x.email,x.id,x.code,x.zpa_code].some(v=>String(v||"").toLowerCase().includes(search)));
      const total=items.length;
      const active_total=items.filter((x:any)=>x.account_status==="active").length;
      return NextResponse.json({total,active_total,items:items.slice(offset,offset+limit)});
    }

    const {data,error}=await supabase.rpc(segment==="members"?"admin_members_list":"admin_users_list",{
      p_search:url.searchParams.get("q")||null,p_status:status||null,
      p_kyc:url.searchParams.get("kyc")||null,p_limit:limit,p_offset:offset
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
    const lineageResult=ids.length?await supabase.rpc("zynth_admin_referral_lineage",{p_admin_id:user.id,p_user_ids:ids}):{data:{},error:null};
    if(lineageResult.error)throw lineageResult.error;
    const lineageByUser=lineageResult.data||{};
    return NextResponse.json({...payload,items:(payload.items||[]).map((x:any)=>({
      ...x,roles:rolesByUser[x.id]||[],referral_lineage:lineageByUser[x.id]||null
    }))});
  }catch(error){
    console.error(error);
    return NextResponse.json({error:"Unable to load users."},{status:500});
  }
}
