import {NextResponse} from "next/server";
import {getAdminContext} from "@/lib/admin/auth";

export async function GET(){
 const {supabase,user}=await getAdminContext();
 if(!user)return NextResponse.json({error:"Administrator access required."},{status:403});
 const {data,error}=await supabase.rpc("zynth_admin_trader_command_center",{p_admin_id:user.id});
 if(error){console.error("ADMIN_TRADER_REGISTER_FAILED",error);return NextResponse.json({error:"Unable to load Trader access."},{status:500});}
 return NextResponse.json({traders:Array.isArray(data?.traders)?data.traders:[],users:Array.isArray(data?.users)?data.users:[]},{headers:{"Cache-Control":"private, no-store, max-age=0"}});
}
export async function POST(req:Request){
 const {supabase,user}=await getAdminContext();
 if(!user)return NextResponse.json({error:"Administrator access required."},{status:403});
 const body=await req.json().catch(()=>null);
 if(!body||body.action!=="promote"||typeof body.userId!=="string")return NextResponse.json({error:"Invalid Trader access request."},{status:400});
 const {data:target,error:targetError}=await supabase.from("users").select("account_status").eq("id",body.userId).maybeSingle();
 if(targetError||!target||target.account_status!=="active")return NextResponse.json({error:"Active ZYNTH account not found."},{status:404});
 const {data:currentRoles,error:rolesError}=await supabase.rpc("zynth_admin_get_user_roles",{p_admin_id:user.id,p_user_id:body.userId});
 if(rolesError)return NextResponse.json({error:"Unable to inspect existing account roles."},{status:400});
 // The RBAC role list is authoritative. Do not infer Investor from the legacy users.role='user' value:
 // Investor is qualification-controlled by the database and must never be manufactured by Trader assignment.
 const roleKeys=Array.isArray(currentRoles)?currentRoles.map((r:any)=>String(r.key||"").toLowerCase()).filter(Boolean):[];
 if(!roleKeys.includes("trader"))roleKeys.push("trader");
 const uniqueRoles=Array.from(new Set(roleKeys));
 const {data,error}=await supabase.rpc("zynth_admin_set_user_roles",{p_admin_id:user.id,p_user_id:body.userId,p_role_keys:uniqueRoles});
 if(error)return NextResponse.json({error:error.message||"Unable to assign Trader role."},{status:400});
 return NextResponse.json({...data,roles:uniqueRoles});
}
