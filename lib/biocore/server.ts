import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getBioCoreUnavailablePayload } from "./policy.mjs";

export type BioCoreAuthResult =
  | { kind:"authenticated"; userId:string }
  | { kind:"unauthenticated" }
  | { kind:"unavailable" };

export async function getBioCoreAuthResult(): Promise<BioCoreAuthResult> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return { kind:"unauthenticated" };
    return { kind:"authenticated", userId:data.user.id };
  } catch {
    return { kind:"unavailable" };
  }
}

export function bioCoreAuthFailure(result: Exclude<BioCoreAuthResult,{kind:"authenticated"}>) {
  if (result.kind === "unauthenticated") {
    return NextResponse.json({error:"AUTH_REQUIRED",message:"Authentication required."},{status:401,headers:{"Cache-Control":"no-store"}});
  }
  return NextResponse.json({error:"BIOCORE_UNAVAILABLE",message:"Biometric verification is not currently available."},{status:503,headers:{"Cache-Control":"no-store","Retry-After":"300"}});
}

export function bioCoreDisabledResponse() {
  return NextResponse.json(getBioCoreUnavailablePayload(),{status:503,headers:{"Cache-Control":"no-store","Retry-After":"300"}});
}
