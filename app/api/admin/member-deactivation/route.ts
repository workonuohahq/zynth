import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin/auth";

export const runtime = "nodejs";

export async function GET() {
  try {
    const { supabase, user } = await getAdminContext();
    if (!user) return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    const { data, error } = await supabase.rpc("zynth_admin_member_deactivation_list", { p_admin_id: user.id });
    if (error) throw error;
    return NextResponse.json(data || { items: [], counts: {} });
  } catch (error) {
    console.error("[ADMIN_MEMBER_DEACTIVATION_GET_FAILED]", error);
    return NextResponse.json({ error: "Unable to load member deactivation schedule." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, user } = await getAdminContext();
    if (!user) return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    const body = await request.json();
    if (body.action !== "cancel") return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
    const userId = String(body.userId || "");
    const reason = String(body.reason || "").trim();
    if (!userId || reason.length < 5) {
      return NextResponse.json({ error: "A member and a reason of at least five characters are required." }, { status: 400 });
    }
    const { data, error } = await supabase.rpc("zynth_admin_cancel_member_deactivation", {
      p_admin_id: user.id, p_user_id: userId, p_reason: reason
    });
    if (error) return NextResponse.json({ error: error.message || "Cancellation failed." }, { status: 409 });
    return NextResponse.json(data || { ok: true });
  } catch (error) {
    console.error("[ADMIN_MEMBER_DEACTIVATION_POST_FAILED]", error);
    return NextResponse.json({ error: "Unable to update this deactivation schedule." }, { status: 500 });
  }
}
