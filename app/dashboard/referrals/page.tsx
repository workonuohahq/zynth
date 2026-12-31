import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import ReferralPage from "@/components/referral-page";

export default async function ReferralsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: roles, error } = await supabase.rpc("zynth_get_my_roles", {
    p_user_id: user.id,
  });

  // ZPA acquisition is the authoritative referral pathway for users assigned the ZPA role.
  if (error || !Array.isArray(roles) || !roles.includes("investor") || roles.includes("zpa")) {
    redirect("/dashboard");
  }
  return <ReferralPage />;
}