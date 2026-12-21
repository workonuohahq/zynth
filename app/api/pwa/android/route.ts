import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RELEASES_API = "https://api.github.com/repos/workonuohahq/zynth/releases/latest";
const APK_MIME = "application/vnd.android.package-archive";

type ReleaseAsset = { name?: string; size?: number; browser_download_url?: string };
type GithubRelease = {
  tag_name?: string;
  name?: string;
  published_at?: string;
  assets?: ReleaseAsset[];
};

async function getLatestGithubRelease() {
  const response = await fetch(RELEASES_API, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    next: { revalidate: 60 },
  });
  if (!response.ok) return null;

  const release = (await response.json()) as GithubRelease;
  const apk = release.assets?.find((asset) => asset.name?.toLowerCase().endsWith(".apk") && asset.browser_download_url);
  if (!apk?.browser_download_url) return null;

  const tag = String(release.tag_name || "");
  const version = tag.replace(/^android-v/i, "").replace(/-build-\d+$/i, "") || release.name || tag;
  return {
    version,
    fileName: apk.name || "zynth-android.apk",
    fileSize: Number(apk.size || 0),
    updatedAt: release.published_at || null,
    downloadUrl: apk.browser_download_url,
    source: "github",
  };
}

async function getLegacyRelease() {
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
    fileName: data.file_name,
    fileSize: Number(data.file_size || 0),
    updatedAt: data.updated_at,
    downloadUrl: publicFile.publicUrl,
    source: "legacy",
  };
}

async function getRelease() {
  try {
    const github = await getLatestGithubRelease();
    if (github) return github;
  } catch (error) {
    console.error("[GITHUB_ANDROID_RELEASE_LOOKUP_FAILED]", error);
  }

  // Keep the last Supabase-hosted APK available during the first GitHub release rollout.
  return getLegacyRelease();
}

export async function GET(request: Request) {
  try {
    const release = await getRelease();
    if (!release) {
      return NextResponse.json({ available: false, release: null }, {
        status: 200,
        headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
      });
    }

    if (new URL(request.url).searchParams.get("download") === "1") {
      const response = NextResponse.redirect(release.downloadUrl, 302);
      response.headers.set("Cache-Control", "public, max-age=60");
      response.headers.set("X-Content-Type-Options", "nosniff");
      response.headers.set("Content-Type", APK_MIME);
      return response;
    }

    return NextResponse.json({
      available: true,
      release: {
        version: release.version,
        fileName: release.fileName,
        fileSize: release.fileSize,
        updatedAt: release.updatedAt,
        source: release.source,
      },
    }, { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } });
  } catch (error) {
    console.error("[PUBLIC_ANDROID_RELEASE_FAILED]", error);
    return NextResponse.json({ available: false, release: null }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
