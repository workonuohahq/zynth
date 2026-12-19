import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  // First-touch cookie wins; body code remains a fallback for older clients.
  const code = String(req.cookies.get("zynth_zpa_referral")?.value || body.code || "").trim().toUpperCase();

  if (!code) return NextResponse.json({ ok: true, skipped: true });

  const { data, error } = await supabase.rpc("zynth_zpa_claim_code", {
    p_user_id: user.id,
    p_code: code,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const response = NextResponse.json(data);
  response.cookies.set("zynth_zpa_referral", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}
