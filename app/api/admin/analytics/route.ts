import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]{10}$/;

export async function GET() {
  const { user } = await getAdminContext();
  if (!user) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });

  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("zynth_analytics_config")
      .select("measurement_id, updated_at")
      .eq("id", true)
      .maybeSingle();
    if (error) throw error;
    return NextResponse.json({
      settings: {
        measurementId: data?.measurement_id || "",
        updatedAt: data?.updated_at || null,
      },
    });
  } catch (error) {
    console.error("Admin analytics settings read failed", error);
    return NextResponse.json({ error: "Unable to load analytics settings." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const { user } = await getAdminContext();
  if (!user) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body.measurementId !== "string") {
    return NextResponse.json({ error: "Enter a GA4 Measurement ID or clear the field to disable analytics." }, { status: 400 });
  }

  const raw = body.measurementId.trim().toUpperCase();
  const measurementId = raw || null;
  if (measurementId && !MEASUREMENT_ID_PATTERN.test(measurementId)) {
    return NextResponse.json({ error: "Measurement ID must use the format G-XXXXXXXXXX (10 letters or numbers after G-)." }, { status: 400 });
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("zynth_analytics_config")
      .upsert({
        id: true,
        measurement_id: measurementId,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      }, { onConflict: "id" })
      .select("measurement_id, updated_at")
      .single();

    if (error) throw error;
    return NextResponse.json({
      ok: true,
      settings: {
        measurementId: data.measurement_id || "",
        updatedAt: data.updated_at,
      },
    });
  } catch (error) {
    console.error("Admin analytics settings update failed", error);
    return NextResponse.json({ error: "Unable to save analytics settings. Please try again." }, { status: 503 });
  }
}
