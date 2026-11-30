import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export async function GET(){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return NextResponse.json({error:"Authentication required."},{status:401});
 const {data,error}=await supabase.rpc("zynth_lead_zpa_dashboard",{p_user_id:user.id});
 if(error)return NextResponse.json({error:error.message},{status:403});
 return NextResponse.json(data||{});
}
