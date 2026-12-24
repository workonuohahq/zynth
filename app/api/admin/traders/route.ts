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
 const {data,error}=await supabase.rpc("zynth_admin_promote_trader",{p_user_id:body.userId,p_admin_id:user.id});
 if(error)return NextResponse.json({error:error.message||"Unable to assign Trader role."},{status:400});
 return NextResponse.json(data);
}
