import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PWA_TOKEN_HEADER, validatePwaCredential } from "@/lib/pwa/server";
import { getBioCoreUnavailablePayload } from "./policy.mjs";

export type BioCoreAuthResult =
  | { kind:"authenticated"; userId:string; authTime:number | null }
  | { kind:"unauthenticated" }
  | { kind:"forbidden" }
  | { kind:"unavailable" };

/**
 * Reuses the existing Supabase Auth identity and validates the installed-app
 * credential again at the route boundary (in addition to middleware).
 */
export async function getBioCoreAuthResult(request: Request): Promise<BioCoreAuthResult> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return { kind:"unauthenticated" };

    const { data: claimsData } = await supabase.auth.getClaims();
    const rawAuthTime = claimsData?.claims?.auth_time;
    const authTime = typeof rawAuthTime === "number"
      ? rawAuthTime
      : typeof rawAuthTime === "string" && /^\\d+$/.test(rawAuthTime)
        ? Number(rawAuthTime)
        : null;

    const pwaToken = request.headers.get(PWA_TOKEN_HEADER);
    if (!pwaToken || !(await validatePwaCredential(supabase, data.user.id, pwaToken))) {
      return { kind:"forbidden" };
    }

    return { kind:"authenticated", userId:data.user.id, authTime };
  } catch {
    return { kind:"unavailable" };
  }
}

export function bioCoreAuthFailure(result: Exclude<BioCoreAuthResult,{kind:"authenticated"}>) {
  if (result.kind === "unauthenticated") {
    return NextResponse.json({error:"AUTH_REQUIRED",message:"Authentication required."},{status:401,headers:{"Cache-Control":"no-store"}});
  }
  if (result.kind === "forbidden") {
    return NextResponse.json({error:"PWA_REQUIRED",message:"A valid ZYNTH installed-app credential is required."},{status:403,headers:{"Cache-Control":"no-store"}});
  }
  return NextResponse.json({error:"BIOCORE_UNAVAILABLE",message:"Biometric verification is not currently available."},{status:503,headers:{"Cache-Control":"no-store","Retry-After":"300"}});
}

export function bioCoreDisabledResponse() {
  return NextResponse.json(getBioCoreUnavailablePayload(),{status:503,headers:{"Cache-Control":"no-store","Retry-After":"300"}});
}

export function bioCoreRecentAuthFailure(auth: Extract<BioCoreAuthResult,{kind:"authenticated"}>) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (auth.authTime === null || auth.authTime > nowSeconds + 30 || nowSeconds - auth.authTime > 300) {
    return NextResponse.json(
      {error:"RECENT_AUTH_REQUIRED",message:"Please sign in again before changing biometric consent."},
      {status:403,headers:{"Cache-Control":"no-store"}}
    );
  }
  return null;
}

export function bioCoreSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function bioCoreReadJson(request: Request): Promise<Record<string, unknown> | null> {
  const contentType = request.headers.get("content-type") || "";
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (!contentType.toLowerCase().includes("application/json") || contentLength > 2048) return null;
  try {
    const raw = await request.text();
    if (!raw || raw.length > 2048) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function bioCoreValidIdempotencyKey(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
