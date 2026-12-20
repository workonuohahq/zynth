import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BUCKET = "zynth-app-releases";
const MAX_APK_BYTES = 50 * 1024 * 1024;
const APK_MIME = "application/vnd.android.package-archive";

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  const { user } = await getAdminContext();
  if (!user) return jsonError("Administrator access required.", 403);

  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("zynth_pwa_releases")
      .select("platform,version,file_name,file_size,updated_at")
      .eq("platform", "android")
      .maybeSingle();
    if (error) throw error;
    return NextResponse.json({ release: data || null }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[ADMIN_PWA_RELEASE_READ_FAILED]", error);
    return jsonError("PWA release storage is not ready. Apply the PWA release migration first.", 503);
  }
}

export async function POST(request: Request) {
  const { user } = await getAdminContext();
  if (!user) return jsonError("Administrator access required.", 403);

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");

  try {
    const admin = createSupabaseAdminClient();
    const storage = admin.storage.from(BUCKET);

    if (action === "prepare") {
      const version = String(body.version || "").trim();
      const fileName = String(body.fileName || "").replace(/[^A-Za-z0-9._+()-]/g, "_").trim();
      const fileSize = Number(body.fileSize);
      if (!/^[0-9A-Za-z][0-9A-Za-z.+_-]{0,39}$/.test(version)) {
        return jsonError("Enter a valid version, for example 1.2.0.");
      }
      if (!/^[A-Za-z0-9][A-Za-z0-9._+()-]{0,119}[.]apk$/i.test(fileName)) return jsonError("Use a simple APK filename with letters, numbers, dots, dashes or underscores.");
      if (!Number.isSafeInteger(fileSize) || fileSize <= 0 || fileSize > MAX_APK_BYTES) {
        return jsonError("The APK must be between 1 byte and 200 MB.");
      }

      const path = `android/${crypto.randomUUID()}.apk`;
      const { data, error } = await storage.createSignedUploadUrl(path, { upsert: false });
      if (error || !data?.token) throw error || new Error("Unable to create a signed upload URL.");
      return NextResponse.json({ path, token: data.token, bucket: BUCKET, contentType: APK_MIME }, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    if (action === "publish") {
      const path = String(body.path || "");
      const version = String(body.version || "").trim();
      const fileName = String(body.fileName || "").replace(/[^A-Za-z0-9._+()-]/g, "_").trim();
      const fileSize = Number(body.fileSize);
      if (!/^android\/[0-9a-f-]{36}\.apk$/i.test(path)) return jsonError("Invalid upload reference.");
      if (!/^[0-9A-Za-z][0-9A-Za-z.+_-]{0,39}$/.test(version)) return jsonError("Invalid release version.");
      if (!/^[A-Za-z0-9][A-Za-z0-9._+()-]{0,119}[.]apk$/i.test(fileName) || !Number.isSafeInteger(fileSize) || fileSize <= 0 || fileSize > MAX_APK_BYTES) {
        return jsonError("Invalid APK details.");
      }

      const directory = path.slice(0, path.lastIndexOf("/"));
      const file = path.slice(path.lastIndexOf("/") + 1);
      const { data: objects, error: listError } = await storage.list(directory, { search: file, limit: 10 });
      if (listError) throw listError;
      const uploaded = objects?.find((item) => item.name === file);
      const uploadedSize = Number(uploaded?.metadata?.size || 0);
      const uploadedMime = String(uploaded?.metadata?.mimetype || "");
      if (!uploaded || uploadedSize !== fileSize || (uploadedMime && uploadedMime !== APK_MIME)) return jsonError("The APK upload could not be verified. Please upload it again.", 409);

      const { data: previous } = await admin
        .from("zynth_pwa_releases")
        .select("file_path")
        .eq("platform", "android")
        .maybeSingle();

      const { error: saveError } = await admin.from("zynth_pwa_releases").upsert({
        platform: "android",
        version,
        file_name: fileName,
        file_path: path,
        file_size: fileSize,
        mime_type: APK_MIME,
        published_by: user.id,
        updated_at: new Date().toISOString(),
      }, { onConflict: "platform" });
      if (saveError) throw saveError;

      if (previous?.file_path && previous.file_path !== path) {
        const { error: cleanupError } = await storage.remove([previous.file_path]);
        if (cleanupError) console.error("[ADMIN_PWA_OLD_APK_CLEANUP_FAILED]", cleanupError);
      }
      return NextResponse.json({ ok: true, version });
    }

    return jsonError("Unsupported PWA release action.");
  } catch (error) {
    console.error("[ADMIN_PWA_RELEASE_WRITE_FAILED]", error);
    return jsonError("Unable to save the Android app release.", 503);
  }
}
