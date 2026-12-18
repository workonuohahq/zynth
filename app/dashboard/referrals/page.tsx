import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import ReferralPage from "@/components/referral-page";

export default async function ReferralsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: isInvestor, error } = await supabase.rpc("zynth_has_role", {
    p_user_id: user.id,
    p_role_key: "investor",
  });

  if (error || !isInvestor) redirect("/dashboard");
  return <ReferralPage />;
}
