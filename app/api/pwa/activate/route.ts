import { randomBytes } from "crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hashPwaToken, isStaleLoginSession } from "@/lib/pwa/server";
import { NextResponse } from "next/server";

function logActivationFailure(stage: string, error?: unknown) {
  const detail = error && typeof error === "object"
    ? {
        code: "code" in error ? String(error.code) : undefined,
        message: "message" in error ? String(error.message).slice(0, 240) : undefined,
      }
    : undefined;
  console.error("[PWA_ACTIVATION_FAILURE]", { stage, ...detail });
}

export async function POST(request: Request) {
  let supabase;
  try {
    supabase = await createSupabaseServerClient({ skipSingleDeviceCheck: true });
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError) {
      logActivationFailure("AUTH_LOOKUP", authError);
      return NextResponse.json({ error: "Your sign-in session could not be verified. Please sign in again.", code: "AUTH_LOOKUP_FAILED" }, {
        status: 401, headers: { "Cache-Control": "private, no-store" }
      });
    }
    if (!user) return NextResponse.json({ error: "Authentication required. Please sign in again.", code: "AUTH_REQUIRED" }, {
      status: 401, headers: { "Cache-Control": "private, no-store" }
    });

    const { data: { session } } = await supabase.auth.getSession();
    const token = randomBytes(32).toString("base64url");
    const tokenHash = await hashPwaToken(token);
    const { error: credentialError } = await supabase.from("zynth_pwa_devices").insert({
      user_id: user.id,
      token_hash: tokenHash
    });
    if (credentialError) {
      logActivationFailure("PWA_CREDENTIAL_CREATE", credentialError);
      return NextResponse.json({ error: "ZYNTH could not create this app's secure credential. Please retry.", code: "CREDENTIAL_CREATE_FAILED" }, {
        status: 500, headers: { "Cache-Control": "private, no-store" }
      });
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
    let registrationFailure: "DEVICE_REGISTRATION_FAILED" | "SESSION_REGISTRATION_FAILED" | "SESSION_REPLACED" | null = null;

    if (nativePlatform && await isStaleLoginSession(supabase, user.id, session?.access_token)) {
      registrationFailure = "SESSION_REPLACED";
    }

    if (nativePlatform && !registrationFailure) {
      const { data: registeredDeviceId, error: deviceError } = await supabase.rpc("zynth_security_register_device", {
        p_device_key: token,
        p_device_name: `ZYNTH ${nativePlatform === "ios" ? "iOS" : "Android"} app`,
        p_device_type: "mobile",
        p_os_name: nativePlatform === "ios" ? "iOS" : "Android",
        p_os_version: request.headers.get("x-zynth-os-version"),
        p_browser_name: "ZYNTH Native",
        p_browser_version: null,
        p_app_mode: "standalone",
        p_user_agent: userAgent,
        p_ip_hash: null,
        p_ip_country: null,
        p_ip_region: null,
        p_ip_city: null
      });
      if (deviceError) {
        registrationFailure = "DEVICE_REGISTRATION_FAILED";
        logActivationFailure("DEVICE_REGISTRATION", deviceError);
      } else if (registeredDeviceId) {
        deviceId = String(registeredDeviceId);
        const { data: registeredSessionId, error: sessionError } = await supabase.rpc("zynth_security_register_session", {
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
        if (sessionError) {
          registrationFailure = /STALE_LOGIN_SESSION|SESSION_ALREADY_REVOKED/.test(sessionError.message || "")
            ? "SESSION_REPLACED" : "SESSION_REGISTRATION_FAILED";
          logActivationFailure("SESSION_REGISTRATION", sessionError);
        } else if (registeredSessionId) {
          sessionId = String(registeredSessionId);
          const { error: revokeError } = await supabase.rpc("zynth_security_revoke_all_other_sessions", { p_current_session_id: registeredSessionId });
          if (revokeError) {
            registrationFailure = "SESSION_REGISTRATION_FAILED";
            sessionId = null;
            logActivationFailure("REVOKE_PREVIOUS_SESSIONS", revokeError);
          }
        } else {
          registrationFailure = "SESSION_REGISTRATION_FAILED";
          logActivationFailure("SESSION_REGISTRATION_NO_ID");
        }
      } else {
        registrationFailure = "DEVICE_REGISTRATION_FAILED";
        logActivationFailure("DEVICE_REGISTRATION_NO_ID");
      }
    }

    // Keep native activation fail-closed: the PWA credential is rolled back
    // unless the device and session are both represented in the security registry.
    if (nativePlatform && (!deviceId || !sessionId)) {
      if (deviceId) {
        const { error: revokeError } = await supabase.rpc("zynth_security_revoke_device", { p_device_id: deviceId });
        if (revokeError) logActivationFailure("DEVICE_ROLLBACK", revokeError);
      }
      const { error: credentialRollbackError } = await supabase.from("zynth_pwa_devices")
        .update({ revoked_at: new Date().toISOString() })
        .eq("user_id", user.id)
        .eq("token_hash", tokenHash)
        .is("revoked_at", null);
      if (credentialRollbackError) logActivationFailure("CREDENTIAL_ROLLBACK", credentialRollbackError);

      const code = registrationFailure || "DEVICE_REGISTRATION_FAILED";
      const error = code === "SESSION_REPLACED"
        ? "This sign-in has been replaced by a newer device session. Please sign in again."
        : code === "SESSION_REGISTRATION_FAILED"
          ? "ZYNTH could not register the secure app session. Please retry."
          : "ZYNTH could not register this device with its security service. Please retry.";
      return NextResponse.json({ error, code }, {
        status: code === "SESSION_REPLACED" ? 409 : 503,
        headers: { "Cache-Control": "private, no-store" }
      });
    }

    return NextResponse.json({ ok: true, token, deviceId, sessionId, platform: nativePlatform || "pwa" }, {
      headers: { "Cache-Control": "private, no-store" }
    });
  } catch (error) {
    logActivationFailure("UNEXPECTED", error);
    return NextResponse.json({ error: "ZYNTH app activation is temporarily unavailable. Please retry.", code: "ACTIVATION_SERVICE_UNAVAILABLE" }, {
      status: 503, headers: { "Cache-Control": "private, no-store" }
    });
  }
}
