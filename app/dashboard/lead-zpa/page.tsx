import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import LeadZpaDesk from "@/components/lead-zpa-desk";

export default async function LeadZpaPage(){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)redirect("/login");
 const {data:roles}=await supabase.rpc("zynth_get_my_roles",{p_user_id:user.id});
 if(!(Array.isArray(roles)&&roles.includes("lead_zpa")))redirect("/dashboard");
 return <LeadZpaDesk/>;
}
