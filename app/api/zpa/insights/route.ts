import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";

const validDate=(value:string|null)=>!!value&&/^\\d{4}-\\d{2}-\\d{2}$/.test(value);

export async function GET(request:Request){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return NextResponse.json({error:"Authentication required."},{status:401});
 const url=new URL(request.url);
 const from=url.searchParams.get("from"),to=url.searchParams.get("to");
 if((from&&!validDate(from))||(to&&!validDate(to)))return NextResponse.json({error:"Invalid reporting dates."},{status:400});
 const {data,error}=await supabase.rpc("zynth_zpa_reporting_insights",{
  p_user_id:user.id,p_from:from||null,p_to:to||null
 });
 if(error)return NextResponse.json({error:error.message},{status:403});
 return NextResponse.json(data||{});
}
