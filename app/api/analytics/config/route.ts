import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("zynth_analytics_config")
      .select("measurement_id")
      .eq("id", true)
      .maybeSingle();

    if (error) throw error;
    return NextResponse.json(
      { measurementId: data?.measurement_id || "" },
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
