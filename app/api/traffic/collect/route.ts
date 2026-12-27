import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const BOT = /bot|crawler|spider|crawling|headless|lighthouse|pagespeed|monitor|uptime|preview|prerender/i;
const PRIVATE_PREFIXES = ["/admin", "/dashboard", "/trader", "/api", "/auth", "/login", "/register", "/install", "/security"];

function classifySource(referrer: string, utmSource: string, utmMedium: string) {
  const source = utmSource.toLowerCase();
  const medium = utmMedium.toLowerCase();
  if (["cpc", "ppc", "paid", "paid_search"].includes(medium) && /google/i.test(source)) return "google_ads";
  let host = "";
  try { host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, ""); } catch {}
  if (!host) return "direct";
  if (host === "google.com" || host.endsWith(".google.com") || host === "google.co.uk" || host.endsWith(".google.co.uk")) return "google";
  if (host === "bing.com" || host.endsWith(".bing.com")) return "bing";
  if (/(facebook|instagram|tiktok|linkedin|youtube|x\.com|twitter)\./i.test(host)) return "social";
  return "referral";
}

export async function POST(request: Request) {
  try {
    const userAgent = request.headers.get("user-agent") || "";
    if (BOT.test(userAgent)) return new NextResponse(null, { status: 204 });

    const origin = request.headers.get("origin");
    if (origin) {
      const host = new URL(origin).hostname.toLowerCase();
      if (!["zynth.devs.surf", "localhost", "127.0.0.1"].includes(host)) {
        return NextResponse.json({ error: "Origin not allowed." }, { status: 403 });
      }
    }

    const body = await request.json().catch(() => null);
    const visitorId = typeof body?.visitorId === "string" ? body.visitorId : "";
    const pagePath = typeof body?.pagePath === "string" ? body.pagePath : "";
    if (!/^[0-9a-f-]{36}$/i.test(visitorId) || !pagePath.startsWith("/") || pagePath.length > 300 || pagePath.startsWith("//")) {
      return NextResponse.json({ error: "Invalid analytics event." }, { status: 400 });
    }
    if (PRIVATE_PREFIXES.some((prefix) => pagePath === prefix || pagePath.startsWith(prefix + "/"))) {
      return new NextResponse(null, { status: 204 });
    }

    const client = await createSupabaseServerClient({ skipSingleDeviceCheck: true });
    const { data: settings } = await client.from("zynth_traffic_settings").select("tracking_enabled,monitored_pages").eq("id", true).maybeSingle();
    if (settings?.tracking_enabled === false) return new NextResponse(null, { status: 204 });
    const monitoredPages = settings?.monitored_pages || ["*"];
    if (!monitoredPages.includes("*") && !monitoredPages.includes(pagePath)) return new NextResponse(null, { status: 204 });

    const referrer = typeof body?.referrer === "string" ? body.referrer.slice(0, 1000) : "";
    const utmSource = typeof body?.utmSource === "string" ? body.utmSource.slice(0, 100) : "";
    const utmMedium = typeof body?.utmMedium === "string" ? body.utmMedium.slice(0, 100) : "";
    let referrerHost: string | null = null;
    try { referrerHost = new URL(referrer).hostname.toLowerCase().slice(0, 180); } catch {}
    const visitorKey = createHash("sha256").update(visitorId).digest("hex");
    const { error } = await client.from("zynth_traffic_events").upsert({
      visitor_key: visitorKey,
      page_path: pagePath,
      source: classifySource(referrer, utmSource, utmMedium),
      referrer_host: referrerHost,
      event_day: new Date().toISOString().slice(0, 10)
    }, { onConflict: "visitor_key,page_path,event_day", ignoreDuplicates: true });

    if (error) {
      console.error("Traffic event write failed", error.message);
      return NextResponse.json({ error: "Analytics temporarily unavailable." }, { status: 503 });
    }
    return new NextResponse(null, { status: 204 });
  } catch {
    return NextResponse.json({ error: "Unable to record analytics." }, { status: 500 });
  }
}
