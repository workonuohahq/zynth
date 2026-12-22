import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getAdminContext } from "@/lib/admin/auth";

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

    // Verified administrators must retain access to the control plane even
    // when their installed Android shell is below the enforced user minimum.
    const { user: adminUser } = await getAdminContext();
    const params = new URL(request.url).searchParams;
    const platform = params.get("platform") === "android" ? "android" : "web";
    const installedBuild = Math.max(0, Number.parseInt(params.get("build") || "0", 10) || 0);
    const minimumBuild = Number(data?.minimum_supported_version_code || 0);
    const forceEnabled = Boolean(data?.force_update_enabled);
    const updateRequired = platform === "android" && forceEnabled && !adminUser && installedBuild < minimumBuild;

    return NextResponse.json({
      platform,
      installedBuild,
      forceUpdateEnabled: forceEnabled,
      minimumSupportedVersionCode: minimumBuild,
      updateRequired,
      adminExempt: Boolean(adminUser),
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
