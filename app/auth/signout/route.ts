import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hashPwaToken } from "@/lib/pwa/server";

function getJwtSessionId(token: string | null | undefined): string | null {
  if (!token) return null;
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const payload = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return typeof payload.session_id === "string" ? payload.session_id : null;
  } catch { return null; }
}

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  const token = request.headers.get("x-zynth-pwa-token");

  if (user && token) {
    const { data: { session } } = await supabase.auth.getSession();
    const authSessionId = getJwtSessionId(session?.access_token);
    if (authSessionId) {
      await supabase.rpc("zynth_security_end_current_session", {
        p_session_key: token,
        p_auth_session_id: authSessionId
      });
    }
    await supabase.from("zynth_pwa_devices")
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("token_hash", await hashPwaToken(token))
      .is("revoked_at", null);
  }

  await supabase.auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL("/login", request.url));
}
