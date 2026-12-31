import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { data: roles, error: roleError } = await supabase.rpc("zynth_get_my_roles", {
    p_user_id: user.id,
  });
  const roleKeys: string[] = Array.isArray(roles) ? roles : [];
  if (roleError || !roleKeys.includes("investor") || roleKeys.includes("zpa")) {
    return NextResponse.json({ error: "Personal investor referrals are not available for this account." }, { status: 403 });
  }

  const { data, error } = await supabase.rpc("zynth_referral_dashboard", { p_user_id: user.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 403 });
  return NextResponse.json(data);
}

// Applying an incoming referral code remains available to any signed-in user.
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  if (!body.code) return NextResponse.json({ error: "Referral code is required." }, { status: 400 });

  const { data, error } = await supabase.rpc("zynth_claim_referral", {
    p_user_id: user.id,
    p_code: String(body.code),
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}