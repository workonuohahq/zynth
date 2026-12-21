import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getLatestAndroidGithubRelease } from "@/lib/pwa/github-releases";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const APK_MIME = "application/vnd.android.package-archive";

async function getInstallationPaused() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("zynth_app_release_controls")
      .select("installation_paused")
      .eq("platform", "android")
      .maybeSingle();
    if (error) {
      console.error("[ANDROID_INSTALLATION_CONTROL_READ_FAILED]", error);
      return false;
    }
    return Boolean(data?.installation_paused);
  } catch (error) {
    // Keep public installation available during a staged migration or if the
    // optional Supabase server credential is temporarily unavailable.
    console.error("[ANDROID_INSTALLATION_CONTROL_UNAVAILABLE]", error);
    return false;
  }
}

async function getLegacyRelease() {
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("zynth_pwa_releases")
      .select("version,file_name,file_path,file_size,updated_at")
      .eq("platform", "android")
      .maybeSingle();
    if (error) throw error;
    if (!data?.file_path) return null;

    const { data: publicFile } = admin.storage.from("zynth-app-releases").getPublicUrl(data.file_path, {
      download: data.file_name,
    });
    return {
      version: data.version,
      versionCode: 0,
      buildNumber: 0,
      fileName: data.file_name,
      fileSize: Number(data.file_size || 0),
      updatedAt: data.updated_at,
      downloadUrl: publicFile.publicUrl,
      releaseUrl: null,
      source: "legacy",
    };
  } catch (error) {
    console.error("[LEGACY_ANDROID_RELEASE_LOOKUP_FAILED]", error);
    return null;
  }
}

async function getRelease() {
  try {
    const github = await getLatestAndroidGithubRelease();
    if (github) {
      return {
        version: github.version,
        versionCode: github.versionCode,
        buildNumber: github.buildNumber,
        fileName: github.apk.name,
        fileSize: Number(github.apk.size || 0),
        updatedAt: github.publishedAt,
        downloadUrl: github.apk.browser_download_url,
        releaseUrl: github.releaseUrl,
        source: "github",
      };
    }
  } catch (error) {
    console.error("[GITHUB_ANDROID_RELEASE_LOOKUP_FAILED]", error);
  }
  return getLegacyRelease();
}

export async function GET(request: Request) {
  try {
    const [release, installationPaused] = await Promise.all([
      getRelease(),
      getInstallationPaused(),
    ]);
    if (!release) {
      return NextResponse.json({ available: false, release: null, installationPaused }, {
        status: 200,
        headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=120" },
      });
    }

    const params = new URL(request.url).searchParams;
    const isDownload = params.get("download") === "1";
    const isMandatoryUpdate = params.get("update") === "1";
    if (isDownload) {
      // Pausing applies to fresh installs. A device already running an older
      // mandatory build must still be able to fetch its required update.
      if (installationPaused && !isMandatoryUpdate) {
        return NextResponse.json({ error: "New Android installations are temporarily paused." }, {
          status: 423,
          headers: { "Cache-Control": "no-store" },
        });
      }
      const response = NextResponse.redirect(release.downloadUrl, 302);
      response.headers.set("Cache-Control", "no-store");
      response.headers.set("X-Content-Type-Options", "nosniff");
      response.headers.set("Content-Type", APK_MIME);
      return response;
    }

    return NextResponse.json({
      available: true,
      installationPaused,
      release: {
        version: release.version,
        versionCode: release.versionCode,
        buildNumber: release.buildNumber,
        fileName: release.fileName,
        fileSize: release.fileSize,
        updatedAt: release.updatedAt,
        releaseUrl: release.releaseUrl,
        source: release.source,
      },
    }, { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=120" } });
  } catch (error) {
    console.error("[PUBLIC_ANDROID_RELEASE_FAILED]", error);
    return NextResponse.json({ available: false, release: null, installationPaused: false }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
