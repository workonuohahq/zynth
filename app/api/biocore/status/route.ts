import { NextResponse } from "next/server";
import { getBioCoreStatus } from "@/lib/biocore/policy.mjs";
import { bioCoreAuthFailure, getBioCoreAuthResult } from "@/lib/biocore/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await getBioCoreAuthResult();
  if (auth.kind !== "authenticated") return bioCoreAuthFailure(auth);
  return NextResponse.json(getBioCoreStatus(),{status:200,headers:{"Cache-Control":"no-store"}});
}
