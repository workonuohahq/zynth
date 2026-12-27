import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin/auth";

export const dynamic = "force-dynamic";

const MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]{10}$/;

export async function GET() {
  const { user, supabase } = await getAdminContext();
  if (!user) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });

  try {
    const { data, error } = await supabase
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
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Admin analytics settings read failed", error);
    return NextResponse.json({ error: "Unable to load analytics settings. Please retry." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const { user, supabase } = await getAdminContext();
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
    const { data, error } = await supabase
      .from("zynth_analytics_config")
      .upsert({
        id: true,
        measurement_id: measurementId,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      }, { onConflict: "id" })
      .select("measurement_id, updated_at")
      .single();

    if (error) {
      console.error("Admin analytics settings database operation failed", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
      return NextResponse.json({ error: "The database rejected this analytics setting. Please retry or contact support." }, { status: 503 });
    }
    return NextResponse.json({
      ok: true,
      settings: {
        measurementId: data.measurement_id || "",
        updatedAt: data.updated_at,
      },
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Admin analytics settings update failed", error);
    return NextResponse.json({ error: "Unable to save analytics settings. Please retry." }, { status: 503 });
  }
}
