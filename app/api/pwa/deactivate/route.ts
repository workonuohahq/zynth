import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hashPwaToken, PWA_TOKEN_HEADER, validatePwaCredential } from "@/lib/pwa/server";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const requestedDeviceId = typeof body.deviceId === "string" ? body.deviceId : "";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const token = request.headers.get(PWA_TOKEN_HEADER);
  if (!token || !(await validatePwaCredential(supabase, user.id, token))) {
    return NextResponse.json({ error: "A valid device credential is required." }, { status: 403 });
  }

  const tokenHash = await hashPwaToken(token);
  const { data: revoked, error } = await supabase
    .from("zynth_pwa_devices")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .eq("token_hash", tokenHash)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();

  if (error || !revoked) {
    return NextResponse.json({ error: "Unable to revoke this device credential." }, { status: 503 });
  }

  // The shared security identity function also revokes matching sessions when
  // the native device record exists. PWA credential revocation above is the
  // fail-closed authority even if optional session telemetry is unavailable.
  let deviceQuery = supabase
    .from("zynth_security_devices")
    .select("id")
    .eq("user_id", user.id)
    .eq("device_key_hash", tokenHash);
  if (requestedDeviceId) deviceQuery = deviceQuery.eq("id", requestedDeviceId);
  const { data: device } = await deviceQuery.maybeSingle();

  let securitySessionsRevoked = false;
  if (device?.id) {
    const { error: revokeError } = await supabase.rpc("zynth_security_revoke_device", { p_device_id: device.id });
    securitySessionsRevoked = !revokeError;
  }

  return NextResponse.json({ ok: true, securitySessionsRevoked }, { headers: { "Cache-Control": "private, no-store" } });
}
