import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAllowedPushEndpoint } from "@/lib/push-endpoint";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid subscription payload." }, { status: 400 });
  }

  const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
  const p256dh = typeof body.keys?.p256dh === "string" ? body.keys.p256dh : "";
  const auth = typeof body.keys?.auth === "string" ? body.keys.auth : "";
  const userAgent = typeof body.userAgent === "string" ? body.userAgent.slice(0, 500) : "";

  if (!isAllowedPushEndpoint(endpoint) || p256dh.length < 16 || p256dh.length > 512 || auth.length < 8 || auth.length > 512) {
    return NextResponse.json({ error: "Invalid push subscription." }, { status: 400 });
  }

  // The database derives the authenticated session from the verified JWT and
  // binds this endpoint to that exact active ZYNTH device session.
  const { error } = await supabase.rpc("zynth_register_push_subscription_v2", {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
    p_user_agent: userAgent,
  });
  if (error) {
    const inactiveSession = /ACTIVE_DEVICE_SESSION_REQUIRED|AUTHENTICATION_REQUIRED/.test(error.message || "");
    console.error("[ZYNTH_PUSH_SUBSCRIPTION_REGISTER_FAILED]", { userId: user.id, code: error.code || null });
    return NextResponse.json({
      error: inactiveSession ? "Your active device session could not be verified. Please sign in again." : "Unable to securely register this device. Please retry.",
      code: inactiveSession ? "ACTIVE_DEVICE_SESSION_REQUIRED" : "PUSH_REGISTRATION_FAILED",
    }, { status: inactiveSession ? 409 : 503 });
  }

  return NextResponse.json({ ok: true, registered: true }, {
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}
