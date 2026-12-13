import { bioCoreAuthFailure, bioCoreDisabledResponse, getBioCoreAuthResult } from "@/lib/biocore/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** No submitted image, embedding or client-supplied liveness claim is trusted. */
export async function POST() {
  const auth = await getBioCoreAuthResult();
  if (auth.kind !== "authenticated") return bioCoreAuthFailure(auth);
  return bioCoreDisabledResponse();
}
