import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getBioCoreStatus } from "@/lib/biocore/policy.mjs";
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

function isPublishedNoticeValid(notice: any): boolean {
  if (!notice || typeof notice.noticeBody !== "string"
      || typeof notice.noticeDigest !== "string"
      || !/^[0-9a-f]{64}$/i.test(notice.noticeDigest)) return false;
  const digest = createHash("sha256").update(notice.noticeBody, "utf8").digest("hex");
  return digest === notice.noticeDigest.toLowerCase();
}

async function consumeLimit(admin: ReturnType<typeof createSupabaseAdminClient>, userId: string, action: string, limit: number) {
  const { data, error } = await admin.rpc("zynth_biocore_consume_rate_limit", {
    p_user_id: userId,
    p_action: action,
    p_limit: limit,
    p_window_seconds: 60
  });
  return error ? null : data === true;
}

export async function GET(request: Request) {
  const auth = await getBioCoreAuthResult(request);
  if (auth.kind !== "authenticated") return bioCoreAuthFailure(auth);

  try {
    const admin = createSupabaseAdminClient();
    const readAllowed = await consumeLimit(admin, auth.userId, "consent_read", 30);
    if (readAllowed === null) {
      return NextResponse.json({ error: "BIOCORE_UNAVAILABLE" }, { status: 503, headers });
    }
    if (!readAllowed) {
      return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429, headers: { ...headers, "Retry-After": "60" } });
    }

    const [notice, state] = await Promise.all([
      admin.rpc("zynth_biocore_current_notice"),
      admin.rpc("zynth_biocore_get_consent_state", { p_user_id: auth.userId })
    ]);
    if (notice.error || state.error || (notice.data !== null && !isPublishedNoticeValid(notice.data))) {
      return NextResponse.json({ error: "BIOCORE_UNAVAILABLE" }, { status: 503, headers });
    }

    return NextResponse.json({
      notice: notice.data ?? null,
      state: state.data ?? { state: "not_consented", purpose: "face_verification" }
    }, { status: 200, headers });
  } catch {
    return NextResponse.json({ error: "BIOCORE_UNAVAILABLE" }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  if (!bioCoreSameOrigin(request)) {
    return NextResponse.json({ error: "ORIGIN_REJECTED" }, { status: 403, headers });
  }

  const auth = await getBioCoreAuthResult(request);
  if (auth.kind !== "authenticated") return bioCoreAuthFailure(auth);
  const recentAuthFailure = bioCoreRecentAuthFailure(auth);
  if (recentAuthFailure) return recentAuthFailure;

  // The server enforces this gate. Hiding the dashboard controls alone is not
  // sufficient protection against direct API requests. Keep false until the
  // approved notice is published, the migration is safely deployed, and the
  // privacy/security release approvals have been recorded.
  const consentFlowEnabled = (getBioCoreStatus() as { consentFlowEnabled?: boolean }).consentFlowEnabled === true;
  if (!consentFlowEnabled) {
    return NextResponse.json(
      { error: "BIOCORE_CONSENT_UNAVAILABLE", message: "Biometric consent collection is not currently available." },
      { status: 503, headers: { ...headers, "Retry-After": "300" } }
    );
  }

  const body = await bioCoreReadJson(request);
  if (!body || Object.keys(body).some(key => !["decision", "noticeVersion", "idempotencyKey"].includes(key))) {
    return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400, headers });
  }
  if ((body.decision !== "granted" && body.decision !== "declined")
      || typeof body.noticeVersion !== "string"
      || body.noticeVersion.length < 1
      || body.noticeVersion.length > 100
      || !bioCoreValidIdempotencyKey(body.idempotencyKey)) {
    return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400, headers });
  }

  try {
    const admin = createSupabaseAdminClient();
    const writeAllowed = await consumeLimit(admin, auth.userId, "consent_write", 5);
    if (writeAllowed === null) {
      return NextResponse.json({ error: "BIOCORE_UNAVAILABLE" }, { status: 503, headers });
    }
    if (!writeAllowed) {
      return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429, headers: { ...headers, "Retry-After": "60" } });
    }

    const { data: notice, error: noticeError } = await admin.rpc("zynth_biocore_current_notice");
    if (noticeError || !isPublishedNoticeValid(notice)) {
      return NextResponse.json({ error: "CONSENT_NOTICE_UNAVAILABLE" }, { status: 503, headers });
    }
    if (notice.noticeVersion !== body.noticeVersion) {
      return NextResponse.json({ error: "CONSENT_NOTICE_STALE" }, { status: 409, headers });
    }

    const { data, error } = await admin.rpc("zynth_biocore_record_consent", {
      p_user_id: auth.userId,
      p_notice_version: notice.noticeVersion,
      p_decision: body.decision,
      p_policy_version: notice.policyVersion,
      p_correlation_id: crypto.randomUUID(),
      p_idempotency_key: body.idempotencyKey
    });
    if (error) {
      const conflict = error.message.includes("BIOCORE_IDEMPOTENCY_CONFLICT")
        || error.message.includes("BIOCORE_NOTICE_STALE_OR_UNPUBLISHED");
      return NextResponse.json(
        { error: conflict ? "CONSENT_CONFLICT" : "BIOCORE_UNAVAILABLE" },
        { status: conflict ? 409 : 503, headers }
      );
    }

    return NextResponse.json({ result: data }, { status: 200, headers });
  } catch {
    return NextResponse.json({ error: "BIOCORE_UNAVAILABLE" }, { status: 503, headers });
  }
}
