import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    return NextResponse.json({ measurementId: "" }, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await supabase.rpc("zynth_get_public_ga4_measurement_id");
    if (error) throw error;
    return NextResponse.json(
      { measurementId: typeof data === "string" ? data : "" },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("Public analytics configuration read failed", error);
    return NextResponse.json(
      { measurementId: "" },
      { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
