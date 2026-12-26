import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAllowedPushEndpoint } from "@/lib/push-endpoint";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { data: sessionId, error: sessionError } = await supabase.rpc("zynth_current_security_session_id");
  if (sessionError) return NextResponse.json({ error: "Unable to verify the active device session." }, { status: 503 });
  if (!sessionId) return NextResponse.json({ error: "Active device session required." }, { status: 409 });

  const body = await req.json().catch(() => ({}));
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
  if (!isAllowedPushEndpoint(endpoint)) return NextResponse.json({ error: "A valid device endpoint is required." }, { status: 400 });

  const { error } = await supabase.from("zynth_push_subscriptions")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .eq("security_session_id", sessionId)
    .eq("endpoint", endpoint)
    .is("revoked_at", null);
  if (error) return NextResponse.json({ error: "Unable to disable push notifications." }, { status: 503 });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
}
