import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isStaleLoginSession, validatePwaCredential, hashPwaToken, PWA_TOKEN_HEADER } from "@/lib/pwa/server";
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
function isMissingRpc(error: any, name: string): boolean {
  const message = String(error?.message || "");
  return error?.code === "PGRST202" || error?.code === "42883"
    || (message.includes("Could not find the function") && message.includes(name));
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
  if (validationError && !isMissingRpc(validationError, "zynth_security_validate_auth_session")) {
    return NextResponse.json({ error: "Unable to verify this device session." }, { status: 503 });
  }

  if (validationError && isMissingRpc(validationError, "zynth_security_validate_auth_session")) {
    const legacyHeartbeat = await supabase.rpc("zynth_security_heartbeat", { p_session_key: token });
    if (!legacyHeartbeat.error && legacyHeartbeat.data === true) {
      const { data: center, error: centerError } = await supabase.rpc("zynth_security_center");
      const currentSession = Array.isArray(center?.sessions)
        ? center.sessions.find((item: any) => item?.current === true && !item?.revoked_at)
        : null;
      if (centerError || !currentSession?.id) {
        return NextResponse.json({ error: "Unable to confirm the active device session." }, { status: 503 });
      }
      const revoke = await supabase.rpc("zynth_security_revoke_all_other_sessions", { p_current_session_id: currentSession.id });
      if (revoke.error) return NextResponse.json({ error: "Unable to enforce single-device access." }, { status: 503 });
      active = true;
      validationError = null;
    }
  }

  if (validationError && isMissingRpc(validationError, "zynth_security_validate_auth_session")
      && await isStaleLoginSession(supabase, user.id, session?.access_token)) {
    return NextResponse.json({ error: "This login is no longer the active device session.", code: "SESSION_REPLACED" }, { status: 409, headers: { "Cache-Control": "private, no-store" } });
  }

  if (validationError || active !== true) {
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
    if (deviceError || !deviceId) return NextResponse.json({ error: "Unable to register this device." }, { status: 500 });

    const args = {
      p_session_key: token, p_device_id: deviceId, p_auth_session_id: authSessionId,
      p_user_agent: request.headers.get("user-agent"),
      p_expires_at: new Date(Date.now() + 2592000000).toISOString()
    };
    let { error: registerError } = await supabase.rpc("zynth_security_register_session_v2", args);
    if (isMissingRpc(registerError, "zynth_security_register_session_v2")) {
      if (await isStaleLoginSession(supabase, user.id, session?.access_token)) {
        return NextResponse.json({ error: "This login is no longer the active device session.", code: "SESSION_REPLACED" }, { status: 409, headers: { "Cache-Control": "private, no-store" } });
      }
      const legacy = await supabase.rpc("zynth_security_register_session", {
        p_session_key: token, p_device_id: deviceId, p_user_agent: request.headers.get("user-agent"),
        p_ip_hash: null, p_ip_country: null, p_ip_region: null, p_ip_city: null,
        p_session_family: null, p_expires_at: args.p_expires_at
      });
      registerError = legacy.error;
      if (!registerError && legacy.data) {
        const revoke = await supabase.rpc("zynth_security_revoke_all_other_sessions", { p_current_session_id: legacy.data });
        registerError = revoke.error;
      }
    }
    if (registerError) {
      const stale = /STALE_LOGIN_SESSION|SESSION_ALREADY_REVOKED/.test(registerError.message || "");
      return NextResponse.json({ error: "This login is no longer the active device session.", code: stale ? "SESSION_REPLACED" : "SESSION_REGISTER_FAILED" }, { status: stale ? 409 : 500, headers: { "Cache-Control": "private, no-store" } });
    }
  }

  await supabase.from("zynth_pwa_devices").update({ last_seen_at: new Date().toISOString() })
    .eq("user_id", user.id).eq("token_hash", await hashPwaToken(token!)).is("revoked_at", null);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
}
