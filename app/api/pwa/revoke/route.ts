import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hashPwaToken, PWA_TOKEN_HEADER, validatePwaCredential } from "@/lib/pwa/server";

// Revokes the per-install API credential as well as the device-registry entry.
// This route is intentionally authenticated; /api/pwa is proxy-public only so
// the PWA install flow can work before a device credential exists.
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const token = request.headers.get(PWA_TOKEN_HEADER);
  if (!token || !(await validatePwaCredential(supabase, user.id, token))) {
    return NextResponse.json({ error: "Active device credential required." }, { status: 403 });
  }

  const { error } = await supabase.from("zynth_pwa_devices")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .eq("token_hash", await hashPwaToken(token))
    .is("revoked_at", null);

  if (error) return NextResponse.json({ error: "Unable to revoke this device credential." }, { status: 503 });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
}
