import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  bioCoreAuthFailure,
  bioCoreReadJson,
  bioCoreRecentAuthFailure,
  bioCoreSameOrigin,
  bioCoreValidIdempotencyKey,
  getBioCoreAuthResult
} from "@/lib/biocore/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!bioCoreSameOrigin(request)) {
    return NextResponse.json({ error: "ORIGIN_REJECTED" }, { status: 403, headers });
  }

  const auth = await getBioCoreAuthResult(request);
  if (auth.kind !== "authenticated") return bioCoreAuthFailure(auth);
  const recentAuthFailure = bioCoreRecentAuthFailure(auth);
  if (recentAuthFailure) return recentAuthFailure;

  const body = await bioCoreReadJson(request);
  if (!body || Object.keys(body).some(key => key !== "idempotencyKey")
      || !bioCoreValidIdempotencyKey(body.idempotencyKey)) {
    return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400, headers });
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data: allowed, error: limitError } = await admin.rpc("zynth_biocore_consume_rate_limit", {
      p_user_id: auth.userId,
      p_action: "consent_withdraw",
      p_limit: 5,
      p_window_seconds: 60
    });
    if (limitError) {
      return NextResponse.json({ error: "BIOCORE_UNAVAILABLE" }, { status: 503, headers });
    }
    if (allowed !== true) {
      return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429, headers: { ...headers, "Retry-After": "60" } });
    }

    const { data: state, error: stateError } = await admin.rpc("zynth_biocore_get_consent_state", {
      p_user_id: auth.userId
    });
    if (stateError) {
      return NextResponse.json({ error: "BIOCORE_UNAVAILABLE" }, { status: 503, headers });
    }

    const policyVersion = typeof state?.policyVersion === "string" && state.policyVersion.length > 0
      ? state.policyVersion
      : "biocore-withdrawal-only-v1";

    const { data, error } = await admin.rpc("zynth_biocore_withdraw_consent", {
      p_user_id: auth.userId,
      p_policy_version: policyVersion,
      p_correlation_id: crypto.randomUUID(),
      p_idempotency_key: body.idempotencyKey
    });
    if (error) {
      return NextResponse.json({ error: "BIOCORE_UNAVAILABLE" }, { status: 503, headers });
    }

    return NextResponse.json({ result: data }, { status: 200, headers });
  } catch {
    return NextResponse.json({ error: "BIOCORE_UNAVAILABLE" }, { status: 503, headers });
  }
}
