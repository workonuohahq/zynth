import { NextRequest, NextResponse } from "next/server";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase/config";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const bridgeSecret = process.env.ZYNTH_REGISTRATION_BRIDGE_SECRET?.trim();
    if (!bridgeSecret) return NextResponse.json({ error: "Registration is temporarily unavailable." }, { status: 503 });
    const body = await request.json().catch(() => ({}));
    // The first-touch ZPA code is held in a server-managed HttpOnly cookie by the proxy,
    // so a refresh, route change or cleared localStorage cannot drop attribution.
    const capturedZpaCode = request.cookies.get("zynth_zpa_referral")?.value || "";
    const zpaCode = (capturedZpaCode || String(body.zpaCode || "")).trim().toUpperCase();
    const response = await fetch(`${SUPABASE_URL}/functions/v1/zynth-registration`, {
      method: "POST",
      cache: "no-store",
      headers: {
        "content-type": "application/json",
        "x-zynth-registration-secret": bridgeSecret,
        apikey: SUPABASE_PUBLISHABLE_KEY,
        authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        "x-real-ip": request.cookies.get("zynth_human_check_id")?.value || "",
        "user-agent": request.headers.get("user-agent") || "",
        "x-zynth-client-id": request.cookies.get("zynth_human_check_id")?.value || "",
      },
      body: JSON.stringify({ ...body, action: "register", zpaCode }),
    });
    const data = await response.json().catch(() => ({}));
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    console.error("ZYNTH registration request failed", error);
    return NextResponse.json({ error: "Registration is temporarily unavailable. Please try again shortly." }, { status: 503 });
  }
}
