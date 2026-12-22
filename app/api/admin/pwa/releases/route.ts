import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin/auth";
import { getAndroidGithubReleases, type AndroidReleaseRecord } from "@/lib/pwa/github-releases";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function readControls(supabase: Awaited<ReturnType<typeof getAdminContext>>["supabase"]) {
  const { data, error } = await supabase.from("zynth_app_release_controls")
    .select("installation_paused,force_update_enabled,minimum_supported_version_code,update_message")
    .eq("platform", "android").maybeSingle();
  if (error) throw error;
  return {
    installationPaused: Boolean(data?.installation_paused),
    forceUpdateEnabled: Boolean(data?.force_update_enabled),
    minimumSupportedVersionCode: Number(data?.minimum_supported_version_code || 0),
    updateMessage: data?.update_message || "A new version of ZYNTH is required. Please update to continue."
  };
}

export async function GET() {
  const { supabase, user } = await getAdminContext();
  if (!user) return jsonError("Administrator access required.", 403);
  try {
    const controls = await readControls(supabase);
    let releases: AndroidReleaseRecord[] = [];
    let releaseHistoryUnavailable = false;
    let githubSyncedAt: string | null = null;
    try {
      const result = await getAndroidGithubReleases();
      releases = result.releases;
      githubSyncedAt = new Date().toISOString();
    } catch (error) {
      // GitHub history is informational. Keep safety controls available even
      // when GitHub is rate-limited or temporarily unreachable.
      console.error("[ADMIN_ANDROID_RELEASE_HISTORY_UNAVAILABLE]", error);
      releaseHistoryUnavailable = true;
    }
    return NextResponse.json({ releases, ...controls, releaseHistoryUnavailable, githubSyncedAt }, {
      headers: { "Cache-Control": "private, no-store" }
    });
  } catch (error) {
    console.error("[ADMIN_ANDROID_RELEASES_READ_FAILED]", error);
    return jsonError("Unable to read Android installation controls.", 503);
  }
}

export async function POST(request: Request) {
  const { supabase, user } = await getAdminContext();
  if (!user) return jsonError("Administrator access required.", 403);
  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");

  try {
    if (action === "set_installation_paused") {
      if (typeof body.paused !== "boolean") return jsonError("A valid installation state is required.");
      const { error } = await supabase.from("zynth_app_release_controls").upsert({
        platform: "android", installation_paused: body.paused, updated_at: new Date().toISOString()
      }, { onConflict: "platform" });
      if (error) throw error;
      return NextResponse.json({ ok: true, installationPaused: body.paused }, {
        headers: { "Cache-Control": "private, no-store" }
      });
    }

    if (action === "set_mandatory_update") {
      if (typeof body.enabled !== "boolean") return jsonError("A valid mandatory-update state is required.");
      const minimum = Number(body.minimumSupportedVersionCode);
      if (body.enabled && minimum < 1) return jsonError("Choose a published minimum Android build greater than zero.");
      const message = String(body.updateMessage || "").trim();
      if (!Number.isSafeInteger(minimum) || minimum < 0) return jsonError("Enter a valid minimum Android build number.");
      if (message.length < 1 || message.length > 500) return jsonError("The update message must contain 1–500 characters.");

      // Publishing verification is required only when turning enforcement on.
      // Disabling it must remain possible during a GitHub outage or rate limit.
      if (body.enabled) {
        const { releases } = await getAndroidGithubReleases();
        const latestBuild = releases[0]?.versionCode || 0;
        if (!latestBuild || minimum > latestBuild) {
          return jsonError("Publish and verify the target APK first. The minimum build cannot exceed the latest published build.");
        }
      }
      const { error } = await supabase.from("zynth_app_release_controls").upsert({
        platform: "android",
        force_update_enabled: body.enabled,
        minimum_supported_version_code: minimum,
        update_message: message,
        updated_at: new Date().toISOString()
      }, { onConflict: "platform" });
      if (error) throw error;
      return NextResponse.json({
        ok: true, forceUpdateEnabled: body.enabled,
        minimumSupportedVersionCode: minimum, updateMessage: message
      }, { headers: { "Cache-Control": "private, no-store" } });
    }

    return jsonError("Unsupported Android release action.");
  } catch (error) {
    console.error("[ADMIN_ANDROID_RELEASE_ACTION_FAILED]", error);
    return jsonError("Unable to complete the Android release action.", 503);
  }
}
