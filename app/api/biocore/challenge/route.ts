import { bioCoreAuthFailure, bioCoreDisabledResponse, getBioCoreAuthResult } from "@/lib/biocore/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** No challenge or nonce is issued until the liveness design is approved. */
export async function POST() {
  const auth = await getBioCoreAuthResult();
  if (auth.kind !== "authenticated") return bioCoreAuthFailure(auth);
  return bioCoreDisabledResponse();
}
