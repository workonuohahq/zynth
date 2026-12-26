import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isStaleLoginSession, PWA_TOKEN_HEADER, validatePwaCredential } from "@/lib/pwa/server";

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

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "heartbeat");
  const supabase = await createSupabaseServerClient({ skipSingleDeviceCheck: action === "register" || action === "heartbeat" });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required.", code: "SESSION_REPLACED" }, { status: 401, headers: { "Cache-Control": "private, no-store" } });

  const token = req.headers.get(PWA_TOKEN_HEADER);
  if (!token || !(await validatePwaCredential(supabase, user.id, token))) {
    return NextResponse.json({ error: "PWA credential required." }, { status: 403 });
  }

  const { data: { session } } = await supabase.auth.getSession();
  const authSessionId = getJwtSessionId(session?.access_token);
  if (!authSessionId) return NextResponse.json({ error: "Authentication session unavailable." }, { status: 401 });

  if (action === "heartbeat") {
    const args = { p_session_key: token, p_auth_session_id: authSessionId };
    const { data, error } = await supabase.rpc("zynth_security_heartbeat_v2", args);
    if (isMissingRpc(error, "zynth_security_heartbeat_v2")) {
      const legacy = await supabase.rpc("zynth_security_heartbeat", { p_session_key: token });
      return NextResponse.json({ active: !legacy.error && legacy.data === true }, { headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json({ active: !error && data === true }, { headers: { "Cache-Control": "private, no-store" } });
  }

  if (action === "register") {
    const { data: deviceId, error: deviceError } = await supabase.rpc("zynth_security_register_device", {
      p_device_key: token,
      p_device_name: "ZYNTH installed app",
      p_device_type: "mobile",
      p_os_name: "PWA",
      p_os_version: null,
      p_browser_name: "Installed app",
      p_browser_version: null,
      p_app_mode: "standalone",
      p_user_agent: req.headers.get("user-agent"),
      p_ip_hash: null,
      p_ip_country: null,
      p_ip_region: null,
      p_ip_city: null
    });
    if (deviceError || !deviceId) {
      return NextResponse.json({ error: "Unable to register device." }, { status: 500 });
    }

    const args = {
      p_session_key: token, p_device_id: deviceId, p_auth_session_id: authSessionId,
      p_user_agent: req.headers.get("user-agent"),
      p_expires_at: new Date(Date.now() + 2592000000).toISOString()
    };
    let { data: sessionId, error: sessionError } = await supabase.rpc("zynth_security_register_session_v2", args);
    if (isMissingRpc(sessionError, "zynth_security_register_session_v2")) {
      if (await isStaleLoginSession(supabase, user.id, session?.access_token)) {
        return NextResponse.json({ error: "This sign-in has been replaced by a newer device session.", code: "SESSION_REPLACED" }, { status: 409 });
      }
      const legacy = await supabase.rpc("zynth_security_register_session", {
        p_session_key: token, p_device_id: deviceId, p_user_agent: req.headers.get("user-agent"),
        p_ip_hash: null, p_ip_country: null, p_ip_region: null, p_ip_city: null,
        p_session_family: null, p_expires_at: args.p_expires_at
      });
      sessionId = legacy.data;
      sessionError = legacy.error;
      if (!sessionError && sessionId) {
        const revoke = await supabase.rpc("zynth_security_revoke_all_other_sessions", { p_current_session_id: sessionId });
        sessionError = revoke.error;
      }
    }
    if (sessionError || !sessionId) {
      const stale = /STALE_LOGIN_SESSION|SESSION_ALREADY_REVOKED/.test(sessionError?.message || "");
      return NextResponse.json({ error: stale ? "This login has been replaced by a newer device session." : "Unable to register this session.", code: stale ? "SESSION_REPLACED" : "SESSION_REGISTER_FAILED" }, { status: stale ? 409 : 500 });
    }

    return NextResponse.json({ ok: true, deviceId, sessionId }, { headers: { "Cache-Control": "private, no-store" } });
  }

  if (action === "revoke") {
    const { data, error } = await supabase.rpc("zynth_security_revoke_session", { p_session_id: String(body.sessionId || "") });
    if (error) return NextResponse.json({ error: "Unable to revoke session." }, { status: 400 });
    return NextResponse.json({ ok: data === true });
  }

  if (action === "revoke_all") {
    const { data, error } = await supabase.rpc("zynth_security_revoke_all_other_sessions", { p_current_session_id: String(body.currentSessionId || "") });
    if (error) return NextResponse.json({ error: "Unable to revoke other sessions." }, { status: 400 });
    return NextResponse.json({ ok: true, count: Number(data || 0) });
  }

  if (action === "revoke_device") {
    const { data, error } = await supabase.rpc("zynth_security_revoke_device", { p_device_id: String(body.deviceId || "") });
    if (error) return NextResponse.json({ error: "Unable to revoke that device." }, { status: 400 });
    return NextResponse.json({ ok: true, count: Number(data || 0) });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
