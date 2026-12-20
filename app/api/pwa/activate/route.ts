import { randomBytes } from "crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hashPwaToken } from "@/lib/pwa/server";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers: { "Cache-Control": "private, no-store" } });

  const token = randomBytes(32).toString("base64url");
  const tokenHash = await hashPwaToken(token);

  const { error } = await supabase.from("zynth_pwa_devices").insert({
    user_id: user.id,
    token_hash: tokenHash
  });

  if (error) {
    return NextResponse.json({ error: "Unable to create secure app credential." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }

  // Native platform headers are descriptive telemetry only. Authentication
  // remains the verified Supabase JWT plus this independently generated
  // per-install credential; User-Agent/platform values never grant access.
  const requestedPlatform = request.headers.get("x-zynth-native-platform")?.toLowerCase();
  const nativePlatform = requestedPlatform === "android" || requestedPlatform === "ios" ? requestedPlatform : null;
  const requestUserAgent = request.headers.get("user-agent") || "";
  const userAgent = nativePlatform ? requestUserAgent : "";
  let deviceId: string | null = null;
  let sessionId: string | null = null;

  try {
    const { data: registeredDeviceId } = await supabase.rpc("zynth_security_register_device", {
      p_device_key: token,
      p_device_name: nativePlatform ? `ZYNTH ${nativePlatform === "ios" ? "iOS" : "Android"} app` : "ZYNTH installed app",
      p_device_type: "mobile",
      p_os_name: nativePlatform ? (nativePlatform === "ios" ? "iOS" : "Android") : "PWA",
      p_os_version: request.headers.get("x-zynth-os-version"),
      p_browser_name: nativePlatform ? "ZYNTH Native" : "Installed app",
      p_browser_version: null,
      p_app_mode: "standalone",
      p_user_agent: userAgent,
      p_ip_hash: null,
      p_ip_country: null,
      p_ip_region: null,
      p_ip_city: null
    });

    if (registeredDeviceId) {
      deviceId = String(registeredDeviceId);
      const { data: registeredSessionId } = await supabase.rpc("zynth_security_register_session", {
        p_session_key: token,
        p_device_id: registeredDeviceId,
        p_user_agent: userAgent,
        p_ip_hash: null,
        p_ip_country: null,
        p_ip_region: null,
        p_ip_city: null,
        p_session_family: token,
        p_expires_at: new Date(Date.now() + 2592000000).toISOString()
      });
      if (registeredSessionId) sessionId = String(registeredSessionId);
    }
  } catch {
    // Existing PWA installs retain their prior best-effort telemetry behavior.
  }

  // Native app activation must be fully represented in the shared device
  // security registry so it can be revoked on sign-out. Fail closed if it
  // cannot be registered; revoke the just-created PWA credential as rollback.
  if (nativePlatform && (!deviceId || !sessionId)) {
    if (deviceId) {
      await supabase.rpc("zynth_security_revoke_device", { p_device_id: deviceId });
    }
    await supabase.from("zynth_pwa_devices")
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("token_hash", tokenHash)
      .is("revoked_at", null);
    return NextResponse.json({ error: "Native device and session security registration is unavailable. Please try again." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }

  return NextResponse.json({ ok: true, token, deviceId, sessionId, platform: nativePlatform || "pwa" }, { headers: { "Cache-Control": "private, no-store" } });
}
