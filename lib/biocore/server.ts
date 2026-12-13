import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PWA_TOKEN_HEADER, validatePwaCredential } from "@/lib/pwa/server";
import { getBioCoreUnavailablePayload } from "./policy.mjs";

export type BioCoreAuthResult =
  | { kind:"authenticated"; userId:string }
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

    const pwaToken = request.headers.get(PWA_TOKEN_HEADER);
    if (!pwaToken || !(await validatePwaCredential(supabase, data.user.id, pwaToken))) {
      return { kind:"forbidden" };
    }

    return { kind:"authenticated", userId:data.user.id };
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
