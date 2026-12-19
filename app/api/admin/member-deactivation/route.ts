import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET() {
  try {
    const { user } = await getAdminContext();
    if (!user) return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    const admin = createSupabaseAdminClient();
    const { data: schedules, error } = await admin.from("zynth_member_deactivation_schedule")
      .select("user_id,registered_at,notice_at,deactivate_at,status,notice_sent_at,deactivated_at,cancelled_at,skip_reason")
      .order("registered_at", { ascending: false }).limit(250);
    if (error) throw error;
    const ids = (schedules || []).map(row => row.user_id);
    const { data: users, error: usersError } = ids.length
      ? await admin.from("users").select("id,email,full_name,account_status").in("id", ids)
      : { data: [], error: null };
    if (usersError) throw usersError;
    const byId = new Map((users || []).map(row => [row.id, row]));
    const items = (schedules || []).map(row => ({ ...row, user: byId.get(row.user_id) || null }));
    return NextResponse.json({
      items,
      counts: {
        pending: items.filter(row => row.status === "pending").length,
        notice: items.filter(row => row.status === "notice").length,
        deactivated: items.filter(row => row.status === "deactivated").length,
        cancelled: items.filter(row => row.status === "cancelled").length,
        skipped: items.filter(row => row.status === "skipped").length
      }
    });
  } catch (error) {
    console.error("[ADMIN_MEMBER_DEACTIVATION_GET_FAILED]", error);
    return NextResponse.json({ error: "Unable to load member deactivation schedule." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await getAdminContext();
    if (!user) return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    const body = await request.json();
    if (body.action !== "cancel") return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
    const userId = String(body.userId || "");
    const reason = String(body.reason || "").trim();
    if (!userId || reason.length < 5) return NextResponse.json({ error: "A member and a reason of at least five characters are required." }, { status: 400 });

    const admin = createSupabaseAdminClient();
    const { data: changed, error } = await admin.from("zynth_member_deactivation_schedule")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by: user.id, cancel_reason: reason, updated_at: new Date().toISOString() })
      .eq("user_id", userId).in("status", ["pending", "notice"]).select("user_id").maybeSingle();
    if (error) throw error;
    if (!changed) return NextResponse.json({ error: "This deactivation is no longer cancellable." }, { status: 409 });
    await admin.from("audit_logs").insert({
      actor_user_id: user.id, action: "member_auto_deactivation_cancelled", target_type: "user", target_id: userId,
      metadata: { reason, source: "admin_control" }
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[ADMIN_MEMBER_DEACTIVATION_POST_FAILED]", error);
    return NextResponse.json({ error: "Unable to update this deactivation schedule." }, { status: 500 });
  }
}
