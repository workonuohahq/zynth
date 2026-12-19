import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { constantTimeEqual } from "@/lib/security-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function notify(admin: ReturnType<typeof createSupabaseAdminClient>, userIds: string[], title: string, body: string, metadata: Record<string, unknown>) {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (!ids.length) return;
  await admin.from("notifications").insert(ids.map(user_id => ({ user_id, title, body, type: "account", metadata })));
}

async function relatedRecipients(admin: ReturnType<typeof createSupabaseAdminClient>, userId: string) {
  const recipients = new Set<string>();
  const [referrals, acquisitions, attributionEvents, adminRole] = await Promise.all([
    admin.from("zynth_referrals").select("referrer_id").eq("referred_user_id", userId),
    admin.from("zynth_zpa_acquisitions").select("zpa_id,attributed_lead_zpa_id").eq("investor_id", userId),
    admin.from("zynth_zpa_attribution_events").select("zpa_code").eq("user_id", userId).eq("status", "processed"),
    admin.from("zynth_roles").select("id").eq("key", "admin").limit(1)
  ]);
  for (const row of referrals.data || []) if (row.referrer_id) recipients.add(row.referrer_id);
  const zpaIds = new Set<string>();
  for (const row of acquisitions.data || []) {
    if (row.zpa_id) { recipients.add(row.zpa_id); zpaIds.add(row.zpa_id); }
    if (row.attributed_lead_zpa_id) recipients.add(row.attributed_lead_zpa_id);
  }
  const codes = Array.from(new Set((attributionEvents.data || []).map(row => row.zpa_code).filter(Boolean)));
  if (codes.length) {
    const { data: codeRows } = await admin.from("zynth_zpa_codes").select("zpa_id").in("code", codes);
    for (const row of codeRows || []) if (row.zpa_id) { recipients.add(row.zpa_id); zpaIds.add(row.zpa_id); }
  }
  if (zpaIds.size) {
    const { data: assignments } = await admin.from("zynth_zpa_lead_assignments").select("lead_zpa_id").in("zpa_id", Array.from(zpaIds)).eq("status", "active");
    for (const row of assignments || []) if (row.lead_zpa_id) recipients.add(row.lead_zpa_id);
  }
  const adminRoleId = adminRole.data?.[0]?.id;
  if (adminRoleId) {
    const { data: admins } = await admin.from("zynth_user_roles").select("user_id").eq("role_id", adminRoleId).eq("is_active", true);
    for (const row of admins || []) if (row.user_id) recipients.add(row.user_id);
  }
  recipients.delete(userId);
  return Array.from(recipients);
}

async function eligibility(admin: ReturnType<typeof createSupabaseAdminClient>, userId: string) {
  const { data: user, error } = await admin.from("users").select("id,account_status,main_wallet_balance,locked_vault_balance").eq("id", userId).maybeSingle();
  if (error || !user) return { eligible: false, reason: "account_record_unavailable" };
  if (user.account_status !== "active") return { eligible: false, reason: "account_not_active" };
  if (Number(user.main_wallet_balance || 0) !== 0 || Number(user.locked_vault_balance || 0) !== 0) return { eligible: false, reason: "account_has_balance" };

  const { data: assignments } = await admin.from("zynth_user_roles").select("role_id").eq("user_id", userId).eq("is_active", true);
  const roleIds = (assignments || []).map(row => row.role_id);
  if (roleIds.length) {
    const { data: roles } = await admin.from("zynth_roles").select("key").in("id", roleIds);
    const protectedRoles = new Set(["admin", "zpa", "lead_zpa", "investor", "trader"]);
    if ((roles || []).some(row => protectedRoles.has(String(row.key).toLowerCase()))) return { eligible: false, reason: "protected_role" };
  }

  const checks = await Promise.all([
    admin.from("zynth_investments").select("id").eq("user_id", userId).limit(1),
    admin.from("transactions").select("id").eq("user_id", userId).limit(1),
    admin.from("deposit_requests").select("id").eq("user_id", userId).limit(1),
    admin.from("withdrawal_requests").select("id").eq("user_id", userId).limit(1),
    admin.from("zynth_kyc_profiles").select("user_id").eq("user_id", userId).limit(1)
  ]);
  if (checks.some(result => result.error)) return { eligible: false, reason: "eligibility_check_unavailable" };
  if (checks.some(result => (result.data || []).length > 0)) return { eligible: false, reason: "existing_financial_or_compliance_activity" };
  return { eligible: true, reason: null };
}

export async function GET(request: Request) {
  const auth = request.headers.get("authorization") || "";
  const secret = request.headers.get("x-cron-secret") || auth.replace(/^Bearer\\s+/i, "").trim();
  if (!process.env.CRON_SECRET || !constantTimeEqual(process.env.CRON_SECRET, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const admin = createSupabaseAdminClient();
    const now = new Date().toISOString();
    const { data: due, error } = await admin.from("zynth_member_deactivation_schedule")
      .select("user_id,registered_at,notice_at,deactivate_at,status")
      .in("status", ["pending", "notice"])
      .or(`and(status.eq.pending,notice_at.lte.${now}),and(status.eq.notice,deactivate_at.lte.${now})`)
      .order("notice_at", { ascending: true }).limit(500);
    if (error) throw error;

    let notices = 0, deactivated = 0, skipped = 0;
    for (const item of due || []) {
      const check = await eligibility(admin, item.user_id);
      if (!check.eligible) {
        await admin.from("zynth_member_deactivation_schedule").update({ status: "skipped", skip_reason: check.reason, updated_at: now }).eq("user_id", item.user_id).in("status", ["pending", "notice"]);
        skipped++;
        continue;
      }

      if (item.status === "pending") {
        const { error: updateError } = await admin.from("zynth_member_deactivation_schedule")
          .update({ status: "notice", notice_sent_at: now, updated_at: now }).eq("user_id", item.user_id).eq("status", "pending");
        if (updateError) continue;
        const recipients = await relatedRecipients(admin, item.user_id);
        await notify(admin, [item.user_id], "Account deactivation scheduled", "Your ZYNTH account has not qualified as an investor. It is scheduled for deactivation in five days. Contact support or complete your investment before the scheduled date.", { event: "member_deactivation_notice", deactivate_at: item.deactivate_at });
        await notify(admin, recipients, "Referred member deactivation notice", "A member in your referral network has received a five-day notice because they have not qualified as an investor. Their referral attribution and history remain preserved.", { event: "referred_member_deactivation_notice", member_id: item.user_id, deactivate_at: item.deactivate_at });
        await admin.from("audit_logs").insert({ action: "member_auto_deactivation_notice", target_type: "user", target_id: item.user_id, metadata: { notice_at: now, deactivate_at: item.deactivate_at, source: "scheduled_cron" } });
        notices++;
      } else if (item.status === "notice") {
        const { data: changed, error: statusError } = await admin.from("users").update({ account_status: "deactivated" }).eq("id", item.user_id).eq("account_status", "active").select("id").maybeSingle();
        if (statusError || !changed) {
          await admin.from("zynth_member_deactivation_schedule").update({ status: "skipped", skip_reason: "account_status_changed_or_update_failed", updated_at: now }).eq("user_id", item.user_id).eq("status", "notice");
          skipped++;
          continue;
        }
        await admin.from("zynth_member_deactivation_schedule").update({ status: "deactivated", deactivated_at: now, updated_at: now }).eq("user_id", item.user_id).eq("status", "notice");
        const recipients = await relatedRecipients(admin, item.user_id);
        await notify(admin, [item.user_id], "Your ZYNTH account has been deactivated", "Your account has been deactivated because it did not qualify as an investor within the conversion period. Your account history and referral attribution have not been deleted. Contact ZYNTH support if you believe this was a mistake.", { event: "member_auto_deactivated" });
        await notify(admin, recipients, "Referred member deactivated", "A member in your referral network has been deactivated after the five-day notice period. Referral attribution and history remain preserved.", { event: "referred_member_deactivated", member_id: item.user_id });
        await admin.from("audit_logs").insert({ action: "member_auto_deactivated", target_type: "user", target_id: item.user_id, metadata: { deactivated_at: now, source: "scheduled_cron" } });
        deactivated++;
      }
    }
    return NextResponse.json({ ok: true, checked: due?.length || 0, notices, deactivated, skipped });
  } catch (error) {
    console.error("[ZYNTH_MEMBER_DEACTIVATION_CRON_FAILED]", error);
    return NextResponse.json({ error: "Member deactivation job failed." }, { status: 500 });
  }
}
