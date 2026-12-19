import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase/config";
import { constantTimeEqual } from "@/lib/security-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  const bearer = authorization.replace(/^Bearer\\s+/i, "").trim();
  const supplied = request.headers.get("x-cron-secret") || bearer;
  if (!process.env.CRON_SECRET || !constantTimeEqual(process.env.CRON_SECRET, supplied)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const internalSecret = process.env.ZYNTH_MEMBER_DEACTIVATION_SECRET;
  const apiKey = process.env.SUPABASE_ANON_KEY || SUPABASE_PUBLISHABLE_KEY;\n  if (!SUPABASE_URL || !apiKey || !internalSecret) {
    return NextResponse.json({ error: "Member deactivation service is not configured." }, { status: 503 });
  }
  try {
    const supabase = createClient(SUPABASE_URL, apiKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
    const { data, error } = await supabase.rpc("zynth_process_member_deactivation", { p_secret: internalSecret });
    if (error) throw error;
    return NextResponse.json(data || { ok: true });
  } catch (error) {
    console.error("[ZYNTH_MEMBER_DEACTIVATION_CRON_FAILED]", error);
    return NextResponse.json({ error: "Member deactivation job failed." }, { status: 500 });
  }
}
