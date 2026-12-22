import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("zynth_app_release_controls")
      .select("force_update_enabled,minimum_supported_version_code,update_message")
      .eq("platform", "android")
      .maybeSingle();
    if (error) throw error;

    const { data: { user } } = await supabase.auth.getUser();
    let adminExempt = false;
    let roleLookupUnavailable = false;
    if (user) {
      const { data: roles, error: rolesError } = await supabase.rpc("zynth_get_my_roles", { p_user_id: user.id });
      if (rolesError) {
        // A role-service outage must not strand the administrator behind an
        // update screen. Fail open only this version gate for authenticated
        // sessions; normal account and authorization checks remain in force.
        roleLookupUnavailable = true;
      } else if (Array.isArray(roles) && roles.includes("admin")) {
        const { data: account, error: accountError } = await supabase
          .from("users").select("account_status").eq("id", user.id).maybeSingle();
        if (accountError) roleLookupUnavailable = true;
        else adminExempt = Boolean(account && account.account_status === "active");
      }
    }

    const params = new URL(request.url).searchParams;
    const platform = params.get("platform") === "android" ? "android" : "web";
    const installedBuild = Math.max(0, Number.parseInt(params.get("build") || "0", 10) || 0);
    const minimumBuild = Number(data?.minimum_supported_version_code || 0);
    const forceEnabled = Boolean(data?.force_update_enabled);
    const updateRequired = platform === "android" && forceEnabled && !adminExempt
      && !roleLookupUnavailable && installedBuild < minimumBuild;

    return NextResponse.json({
      platform,
      installedBuild,
      forceUpdateEnabled: forceEnabled,
      minimumSupportedVersionCode: minimumBuild,
      updateRequired,
      adminExempt,
      versionGateFailOpen: roleLookupUnavailable,
      updateMessage: data?.update_message || "A new version of ZYNTH is required. Please update to continue."
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("[PWA_VERSION_CHECK_FAILED]", error);
    return NextResponse.json({ error: "Unable to verify the installed ZYNTH version." }, {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }
}
