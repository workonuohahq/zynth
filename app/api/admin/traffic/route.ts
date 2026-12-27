import { NextResponse } from "next/server";
import { createSign } from "node:crypto";
import { getAdminContext } from "@/lib/admin/auth";

export const dynamic = "force-dynamic";

const PROPERTY_DEFAULT = "sc-domain:zynth.devs.surf";
const cleanLines = (value: unknown, max: number): string[] => {
  const source: unknown[] = Array.isArray(value) ? value : typeof value === "string" ? value.split(/\r?\n/) : [];
  const unique: string[] = [];
  for (const item of source) {
    const cleaned = String(item).trim();
    if (cleaned && !unique.includes(cleaned)) unique.push(cleaned);
    if (unique.length >= max) break;
  }
  return unique;
};

function b64url(value: string | Buffer) {
  return Buffer.from(value).toString("base64url");
}

async function getSearchConsoleToken() {
  const email = process.env.GOOGLE_SEARCH_CONSOLE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.GOOGLE_SEARCH_CONSOLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !privateKey) return null;
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: email,
    scope: "https://www.googleapis.com/auth/webmasters.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  }));
  const unsigned = header + "." + claim;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const assertion = unsigned + "." + signer.sign(privateKey).toString("base64url");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    cache: "no-store"
  });
  if (!response.ok) throw new Error("Google Search Console authentication failed. Check the service-account credentials.");
  const payload = await response.json();
  return typeof payload.access_token === "string" ? payload.access_token : null;
}

export async function GET() {
  const { supabase: db, user } = await getAdminContext();
  if (!user) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  try {
    const since = new Date(Date.now() - 30 * 86400000).toISOString();
    const [eventsResult, searchResult, settingsResult] = await Promise.all([
      db.from("zynth_traffic_events").select("visitor_key,page_path,source,event_day,occurred_at").gte("occurred_at", since).order("occurred_at", { ascending: false }).limit(10000),
      db.from("zynth_search_console_daily").select("query,page,clicks,impressions,ctr,position,range_start,range_end,synced_at").order("range_end", { ascending: false }).limit(1000),
      db.from("zynth_traffic_settings").select("tracking_enabled,target_keywords,monitored_pages,search_console_property,updated_at").eq("id", true).maybeSingle()
    ]);
    if (eventsResult.error || searchResult.error || settingsResult.error) throw new Error("Unable to read traffic intelligence data.");
    const events = eventsResult.data || [];
    const visitors = new Set(events.map((event) => event.visitor_key));
    const sources = new Map<string, number>();
    const pages = new Map<string, number>();
    const days = new Map<string, number>();
    for (const event of events) {
      sources.set(event.source, (sources.get(event.source) || 0) + 1);
      pages.set(event.page_path, (pages.get(event.page_path) || 0) + 1);
      days.set(event.event_day, (days.get(event.event_day) || 0) + 1);
    }
    const allSearchRows = searchResult.data || [];
    const latestRangeEnd = allSearchRows[0]?.range_end;
    const searchRows = latestRangeEnd ? allSearchRows.filter((row) => row.range_end === latestRangeEnd) : [];
    const search = searchRows.reduce((acc, row) => ({
      clicks: acc.clicks + Number(row.clicks || 0),
      impressions: acc.impressions + Number(row.impressions || 0),
      weightedPosition: acc.weightedPosition + Number(row.position || 0) * Number(row.impressions || 0),
      weight: acc.weight + Number(row.impressions || 0)
    }), { clicks: 0, impressions: 0, weightedPosition: 0, weight: 0 });
    const settings: any = settingsResult.data || {};
    const sourceBreakdown: { source: string; count: number }[] = [];
    sources.forEach((count, source) => sourceBreakdown.push({ source, count }));
    const topPages: { page: string; count: number }[] = [];
    pages.forEach((count, page) => topPages.push({ page, count }));
    const daily: { day: string; count: number }[] = [];
    days.forEach((count, day) => daily.push({ day, count }));
    return NextResponse.json({
      analytics: {
        pageVisits: events.length,
        visitors: visitors.size,
        googleVisits: (sources.get("google") || 0) + (sources.get("google_ads") || 0),
        googleOrganicVisits: sources.get("google") || 0,
        googleAdsVisits: sources.get("google_ads") || 0,
        sourceBreakdown: sourceBreakdown.sort((a, b) => b.count - a.count),
        topPages: topPages.sort((a, b) => b.count - a.count).slice(0, 10),
        daily: daily.sort((a, b) => a.day.localeCompare(b.day)),
        search: {
          clicks: search.clicks,
          impressions: search.impressions,
          ctr: search.impressions ? search.clicks / search.impressions : 0,
          averagePosition: search.weight ? search.weightedPosition / search.weight : null,
          queries: searchRows.slice(0, 30)
        }
      },
      settings: {
        trackingEnabled: settings.tracking_enabled !== false,
        targetKeywords: settings.target_keywords || [],
        monitoredPages: settings.monitored_pages || ["*"],
        property: settings.search_console_property || PROPERTY_DEFAULT,
        updatedAt: settings.updated_at || null
      },
      searchConsole: {
        configured: Boolean(process.env.GOOGLE_SEARCH_CONSOLE_CLIENT_EMAIL && process.env.GOOGLE_SEARCH_CONSOLE_PRIVATE_KEY),
        property: settings.search_console_property || PROPERTY_DEFAULT
      },
      rangeDays: 30,
      note: "Traffic analytics count consented, first-party browser sessions. Google Search Console clicks and impressions are reported separately and are not inferred from referrers."
    });
  } catch (error) {
    console.error("Admin traffic analytics read failed", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to load traffic analytics." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const { supabase: db, user } = await getAdminContext();
  if (!user) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  if (body.action === "save-settings") {
    const keywords = cleanLines(body.targetKeywords, 100).map((item) => item.slice(0, 120));
    const pages = cleanLines(body.monitoredPages, 100).filter((item) => item === "*" || (item.startsWith("/") && !item.startsWith("//") && !item.includes("..") && !["/admin","/dashboard","/trader","/api","/auth","/login","/register","/install"].some((prefix) => item === prefix || item.startsWith(prefix + "/")))).map((item) => item.slice(0, 300));
    if (!pages.length) return NextResponse.json({ error: "Add at least one valid public page path." }, { status: 400 });
    const property = typeof body.searchConsoleProperty === "string" ? body.searchConsoleProperty.trim() : PROPERTY_DEFAULT;
    if (!/^(sc-domain:[a-z0-9.-]+|https:\/\/zynth\.devs\.surf\/?$)/i.test(property)) return NextResponse.json({ error: "Use the ZYNTH Search Console property, such as sc-domain:zynth.devs.surf or https://zynth.devs.surf/." }, { status: 400 });
    const { error } = await db.from("zynth_traffic_settings").upsert({
      id: true,
      tracking_enabled: body.trackingEnabled === true,
      target_keywords: keywords,
      monitored_pages: pages,
      search_console_property: property,
      updated_by: user.id,
      updated_at: new Date().toISOString()
    }, { onConflict: "id" });
    if (error) return NextResponse.json({ error: "Unable to save traffic settings." }, { status: 503 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "sync-search-console") {
    try {
      const token = await getSearchConsoleToken();
      if (!token) return NextResponse.json({ error: "Google Search Console is not connected. Add GOOGLE_SEARCH_CONSOLE_CLIENT_EMAIL and GOOGLE_SEARCH_CONSOLE_PRIVATE_KEY to the ZYNTH Vercel production environment, then grant the service account access to the Search Console property." }, { status: 409 });
      const { data: settings } = await db.from("zynth_traffic_settings").select("target_keywords,search_console_property").eq("id", true).maybeSingle();
      const property = settings?.search_console_property || PROPERTY_DEFAULT;
      const end = new Date(Date.now() - 3 * 86400000);
      const start = new Date(end.getTime() - 27 * 86400000);
      const iso = (date: Date) => date.toISOString().slice(0, 10);
      const response = await fetch("https://www.googleapis.com/webmasters/v3/sites/" + encodeURIComponent(property) + "/searchAnalytics/query", {
        method: "POST",
        headers: { authorization: "Bearer " + token, "content-type": "application/json" },
        body: JSON.stringify({ startDate: iso(start), endDate: iso(end), dimensions: ["query", "page"], rowLimit: 1000, type: "web" }),
        cache: "no-store"
      });
      if (!response.ok) {
        const message = await response.text();
        console.error("Search Console API error", response.status, message.slice(0, 500));
        return NextResponse.json({ error: response.status === 403 ? "The service account needs access to the ZYNTH Search Console property." : "Google Search Console could not return search performance data." }, { status: 502 });
      }
      const payload = await response.json();
      const keywords = (settings?.target_keywords || []).map((item: string) => item.toLowerCase());
      const rows = (payload.rows || []).filter((row: any) => {
        if (!keywords.length) return true;
        const query = String(row.keys?.[0] || "").toLowerCase();
        return keywords.some((keyword: string) => query.includes(keyword));
      }).map((row: any) => ({
        property,
        range_start: iso(start),
        range_end: iso(end),
        query: String(row.keys?.[0] || "").slice(0, 500),
        page: String(row.keys?.[1] || "").slice(0, 1000) || null,
        clicks: Math.max(0, Math.round(Number(row.clicks || 0))),
        impressions: Math.max(0, Math.round(Number(row.impressions || 0))),
        ctr: Math.max(0, Number(row.ctr || 0)),
        position: Math.max(0, Number(row.position || 0)),
        synced_at: new Date().toISOString()
      }));
      if (rows.length) {
        const { error } = await db.from("zynth_search_console_daily").upsert(rows, { onConflict: "property,range_start,range_end,query,page" });
        if (error) throw new Error("Search Console data could not be saved.");
      }
      return NextResponse.json({ ok: true, rows: rows.length, rangeStart: iso(start), rangeEnd: iso(end) });
    } catch (error) {
      console.error("Search Console sync failed", error);
      return NextResponse.json({ error: error instanceof Error ? error.message : "Search Console sync failed." }, { status: 502 });
    }
  }

  return NextResponse.json({ error: "Unsupported traffic action." }, { status: 400 });
}
