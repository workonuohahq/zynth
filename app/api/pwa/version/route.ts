import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getLatestAndroidGithubRelease } from "@/lib/pwa/github-releases";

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

    const params = new URL(request.url).searchParams;
    const platform = params.get("platform") === "android" ? "android" : "web";
    const installedBuild = Math.max(0, Number.parseInt(params.get("build") || "0", 10) || 0);
    const release = platform === "android" ? await getLatestAndroidGithubRelease() : null;
    const minimumBuild = Number(data?.minimum_supported_version_code || 0);
    const forceEnabled = Boolean(data?.force_update_enabled);
    const updateRequired = platform === "android" && forceEnabled && installedBuild < minimumBuild;

    return NextResponse.json({
      platform,
      installedBuild,
      forceUpdateEnabled: forceEnabled,
      minimumSupportedVersionCode: minimumBuild,
      updateRequired,
      updateMessage: data?.update_message || "A new version of ZYNTH is required. Please update to continue.",
      latestRelease: release ? {
        version: release.version,
        versionCode: release.versionCode,
        downloadUrl: "/api/pwa/android?download=1&update=1",
        releaseUrl: release.releaseUrl
      } : null
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("[PWA_VERSION_CHECK_FAILED]", error);
    return NextResponse.json({ error: "Unable to verify the installed ZYNTH version." }, {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }
}
