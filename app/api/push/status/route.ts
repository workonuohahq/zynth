import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAllowedPushEndpoint } from "@/lib/push-endpoint";

export const dynamic = "force-dynamic";

const privateHeaders = { "Cache-Control": "private, no-store, max-age=0" };

export async function GET(req: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers: privateHeaders });

  const { data: sessionId, error: sessionError } = await supabase.rpc("zynth_current_security_session_id");
  if (sessionError) {
    return NextResponse.json({ error: "Unable to verify the active device session." }, { status: 503, headers: privateHeaders });
  }
  if (!sessionId) {
    return NextResponse.json({ active: false, count: 0, serverCheckedAt: new Date().toISOString() }, { headers: privateHeaders });
  }

  const endpoint = new URL(req.url).searchParams.get("endpoint") || "";
  if (endpoint) {
    if (!isAllowedPushEndpoint(endpoint)) {
      return NextResponse.json({ active: false, verified: false }, { status: 400, headers: privateHeaders });
    }
    const [{ data: subscription, error: subscriptionError }, { data: preferences, error: preferenceError }] = await Promise.all([
      supabase.from("zynth_push_subscriptions").select("id,last_seen_at")
        .eq("user_id", user.id).eq("security_session_id", sessionId)
        .eq("endpoint", endpoint).is("revoked_at", null).maybeSingle(),
      supabase.from("zynth_notification_preferences").select("push_enabled").eq("user_id", user.id).maybeSingle(),
    ]);
    if (subscriptionError || preferenceError) {
      return NextResponse.json({ error: "Unable to verify this device subscription." }, { status: 503, headers: privateHeaders });
    }
    const active = Boolean(subscription) && preferences?.push_enabled !== false;
    return NextResponse.json({
      active,
      verified: active,
      preferenceEnabled: preferences?.push_enabled !== false,
      serverCheckedAt: new Date().toISOString(),
    }, { headers: privateHeaders });
  }

  const [{ data: subscriptions, error: subscriptionError }, { data: preferences, error: preferenceError }] = await Promise.all([
    supabase.from("zynth_push_subscriptions").select("id,endpoint,last_seen_at")
      .eq("user_id", user.id).eq("security_session_id", sessionId)
      .is("revoked_at", null).limit(20),
    supabase.from("zynth_notification_preferences").select("push_enabled").eq("user_id", user.id).maybeSingle(),
  ]);
  if (subscriptionError || preferenceError) {
    return NextResponse.json({ error: "Unable to check push subscriptions." }, { status: 503, headers: privateHeaders });
  }
  const activeCount = preferences?.push_enabled === false ? 0 : subscriptions?.length || 0;
  return NextResponse.json({
    active: activeCount > 0,
    count: activeCount,
    serverCheckedAt: new Date().toISOString(),
  }, { headers: privateHeaders });
}
