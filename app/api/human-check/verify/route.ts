import { NextRequest, NextResponse } from "next/server";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase/config";
import { getHumanCheckClientId } from "@/lib/human-check/client-id";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const bridgeSecret = process.env.ZYNTH_REGISTRATION_BRIDGE_SECRET?.trim();
    if (!bridgeSecret) return NextResponse.json({ error: "Human verification is temporarily unavailable." }, { status: 503 });
    const body = await request.json().catch(() => ({}));
    const clientId = getHumanCheckClientId(request);
    const response = await fetch(`${SUPABASE_URL}/functions/v1/zynth-registration`, {
      method: "POST",
      cache: "no-store",
      headers: {
        "content-type": "application/json",
        "x-zynth-registration-secret": bridgeSecret,
        apikey: SUPABASE_PUBLISHABLE_KEY,
        authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        "x-real-ip": clientId,
        "user-agent": request.headers.get("user-agent") || "",
        "x-zynth-client-id": clientId,
      },
      body: JSON.stringify({ ...body, action: "verify" }),
    });
    const data = await response.json().catch(() => ({}));
    return NextResponse.json(data, { status: response.status, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Human Check verification request failed", error);
    return NextResponse.json({ error: "Human verification is temporarily unavailable. Please try again shortly." }, { status: 503 });
  }
}
