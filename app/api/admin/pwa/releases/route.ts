import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin/auth";
import { getAndroidGithubReleases } from "@/lib/pwa/github-releases";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GITHUB_REPO = "workonuohahq/zynth";
const GITHUB_API = `https://api.github.com/repos/${GITHUB_REPO}`;

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function readInstallationPaused(supabase: Awaited<ReturnType<typeof getAdminContext>>["supabase"]) {
  const { data, error } = await supabase
    .from("zynth_app_release_controls")
    .select("installation_paused")
    .eq("platform", "android")
    .maybeSingle();
  if (error) throw error;
  return Boolean(data?.installation_paused);
}

export async function GET() {
  const { supabase, user } = await getAdminContext();
  if (!user) return jsonError("Administrator access required.", 403);

  try {
    const [{ releases }, installationPaused] = await Promise.all([
      getAndroidGithubReleases(),
      readInstallationPaused(supabase),
    ]);
    return NextResponse.json({
      releases,
      installationPaused,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[ADMIN_ANDROID_RELEASES_READ_FAILED]", error);
    return jsonError("Unable to read Android releases or installation controls.", 503);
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
        platform: "android",
        installation_paused: body.paused,
        updated_at: new Date().toISOString(),
      }, { onConflict: "platform" });
      if (error) throw error;
      return NextResponse.json({ ok: true, installationPaused: body.paused }, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    return jsonError("Unsupported Android release action.");
  } catch (error) {
    console.error("[ADMIN_ANDROID_RELEASE_ACTION_FAILED]", error);
    return jsonError("Unable to complete the Android release action.", 503);
  }
}
