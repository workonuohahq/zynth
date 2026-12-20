import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("zynth_pwa_releases")
      .select("version,file_name,file_path,file_size,updated_at")
      .eq("platform", "android")
      .maybeSingle();
    if (error) throw error;

    if (new URL(request.url).searchParams.get("download") === "1") {
      if (!data?.file_path) {
        return NextResponse.json({ error: "The Android app is not available yet." }, {
          status: 404,
          headers: { "Cache-Control": "no-store" },
        });
      }
      const { data: publicFile } = admin.storage.from("zynth-app-releases").getPublicUrl(data.file_path, {
        download: data.file_name,
      });
      const response = NextResponse.redirect(publicFile.publicUrl, 302);
      response.headers.set("Cache-Control", "private, no-store");
      response.headers.set("X-Content-Type-Options", "nosniff");
      return response;
    }

    return NextResponse.json({
      available: Boolean(data?.file_path),
      release: data ? {
        version: data.version,
        fileName: data.file_name,
        fileSize: data.file_size,
        updatedAt: data.updated_at,
      } : null,
    }, { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } });
  } catch (error) {
    console.error("[PUBLIC_PWA_ANDROID_RELEASE_FAILED]", error);
    return NextResponse.json({ available: false, release: null }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
