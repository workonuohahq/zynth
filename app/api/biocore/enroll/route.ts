import { bioCoreAuthFailure, bioCoreDisabledResponse, getBioCoreAuthResult } from "@/lib/biocore/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** No biometric payload is accepted in this foundation release. */
export async function POST() {
  const auth = await getBioCoreAuthResult();
  if (auth.kind !== "authenticated") return bioCoreAuthFailure(auth);
  return bioCoreDisabledResponse();
}
