import { createSupabaseServerClient } from "@/lib/supabase/server";
import { validatePwaCredential, hashPwaToken, PWA_TOKEN_HEADER } from "@/lib/pwa/server";
import { NextResponse } from "next/server";

function getJwtSessionId(token: string | null | undefined): string | null {
  if (!token) return null;
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const payload = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return typeof payload.session_id === "string" ? payload.session_id : null;
  } catch { return null; }
}
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient({ skipSingleDeviceCheck: true });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers: { "Cache-Control": "private, no-store" } });

  const token = request.headers.get(PWA_TOKEN_HEADER);
  const valid = await validatePwaCredential(supabase, user.id, token);
  if (!valid) return NextResponse.json({ error: "PWA credential required.", code: "PWA_REQUIRED" }, { status: 403, headers: { "Cache-Control": "private, no-store" } });

  const { data: { session } } = await supabase.auth.getSession();
  const authSessionId = getJwtSessionId(session?.access_token);
  if (!authSessionId) return NextResponse.json({ error: "Authentication session unavailable." }, { status: 401 });

  let { data: active, error: validationError } = await supabase.rpc("zynth_security_validate_auth_session", {
    p_auth_session_id: authSessionId,
    p_session_key: token
  });
  if (validationError) {
    console.error("[ZYNTH_PWA_VALIDATION_UNAVAILABLE]", { code: validationError.code, message: String(validationError.message || "").slice(0, 180) });
    return NextResponse.json({ error: "Unable to verify this device session right now.", code: "SECURITY_VALIDATION_UNAVAILABLE" }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }

  if (active !== true) {
    const { data: deviceId, error: deviceError } = await supabase.rpc("zynth_security_register_device", {
      p_device_key: token,
      p_device_name: "ZYNTH installed app",
      p_device_type: "mobile",
      p_os_name: "PWA",
      p_os_version: null,
      p_browser_name: "Installed app",
      p_browser_version: null,
      p_app_mode: "standalone",
      p_user_agent: request.headers.get("user-agent"),
      p_ip_hash: null,
      p_ip_country: null,
      p_ip_region: null,
      p_ip_city: null
    });
    if (deviceError || !deviceId) {
      console.error("[ZYNTH_PWA_DEVICE_REGISTER_FAILED]", { code: deviceError?.code, message: String(deviceError?.message || "").slice(0, 180) });
      return NextResponse.json({ error: "Unable to register this device right now.", code: "DEVICE_REGISTER_FAILED" }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
    }

    const args = {
      p_session_key: token, p_device_id: deviceId, p_auth_session_id: authSessionId,
      p_user_agent: request.headers.get("user-agent"),
      p_expires_at: new Date(Date.now() + 2592000000).toISOString()
    };
    const { error: registerError } = await supabase.rpc("zynth_security_register_session_v2", args);
    if (registerError) {
      const stale = /STALE_LOGIN_SESSION|SESSION_ALREADY_REVOKED/.test(registerError.message || "");
      console.error("[ZYNTH_PWA_SESSION_REGISTER_FAILED]", { code: registerError.code, message: String(registerError.message || "").slice(0, 180) });
      return NextResponse.json({ error: stale ? "This login is no longer the active device session." : "Unable to register this device session right now.", code: stale ? "SESSION_REPLACED" : "SESSION_REGISTER_FAILED" }, { status: stale ? 409 : 503, headers: { "Cache-Control": "private, no-store" } });
    }
  }

  await supabase.from("zynth_pwa_devices").update({ last_seen_at: new Date().toISOString() })
    .eq("user_id", user.id).eq("token_hash", await hashPwaToken(token!)).is("revoked_at", null);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
}
