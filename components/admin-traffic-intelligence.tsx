"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, BarChart3, CheckCircle2, Clock3, Globe2, RefreshCw, Search, Settings2, TrendingUp, Users } from "lucide-react";
import styles from "./admin-traffic-intelligence.module.css";

type TrafficData = {
  analytics: {
    pageVisits: number;
    visitors: number;
    googleVisits: number;
    googleOrganicVisits: number;
    googleAdsVisits: number;
    sourceBreakdown: { source: string; count: number }[];
    topPages: { page: string; count: number }[];
    daily: { day: string; count: number }[];
    search: { clicks: number; impressions: number; ctr: number; averagePosition: number | null; queries: any[] };
  };
  settings: { trackingEnabled: boolean; targetKeywords: string[]; monitoredPages: string[]; property: string; updatedAt: string | null };
  searchConsole: { configured: boolean; property: string };
  note: string;
};

const number = (value: number) => Number(value || 0).toLocaleString("en-GB");
const percent = (value: number) => (Number(value || 0) * 100).toFixed(2) + "%";
const sourceName: Record<string, string> = {
  google: "Google organic referrals",
  google_ads: "Google Ads referrals",
  bing: "Bing referrals",
  social: "Social media",
  referral: "Other referrals",
  direct: "Direct / unknown",
  other: "Other"
};

export default function AdminTrafficIntelligence() {
  const [data, setData] = useState<TrafficData | null>(null);
  const [keywords, setKeywords] = useState("");
  const [pages, setPages] = useState("*");
  const [property, setProperty] = useState("sc-domain:zynth.devs.surf");
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/traffic", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load traffic intelligence.");
      setData(result);
      setKeywords((result.settings.targetKeywords || []).join("\n"));
      setPages((result.settings.monitoredPages || ["*"]).join("\n"));
      setProperty(result.settings.property || "sc-domain:zynth.devs.surf");
      setEnabled(result.settings.trackingEnabled !== false);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to load traffic intelligence.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const chart = useMemo(() => {
    const rows = data?.analytics.daily || [];
    const max = Math.max(1, ...rows.map((row) => row.count));
    return rows.slice(-14).map((row) => ({ ...row, height: Math.max(3, (row.count / max) * 100) }));
  }, [data]);

  async function saveSettings() {
    setSaving(true);
    setNotice("");
    try {
      const response = await fetch("/api/admin/traffic", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "save-settings",
          trackingEnabled: enabled,
          targetKeywords: keywords.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
          monitoredPages: pages.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
          searchConsoleProperty: property
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save settings.");
      setNotice("Traffic settings saved.");
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to save settings.");
    } finally {
      setSaving(false);
    }
  }

  async function syncSearchConsole() {
    setSyncing(true);
    setNotice("");
    try {
      const response = await fetch("/api/admin/traffic", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "sync-search-console" })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Search Console sync failed.");
      setNotice(`Search Console synced: ${number(result.rows)} query/page rows for ${result.rangeStart} – ${result.rangeEnd}.`);
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Search Console sync failed.");
    } finally {
      setSyncing(false);
    }
  }

  const analytics = data?.analytics;
  const search = analytics?.search;

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div>
          <span className={styles.eyebrow}>GROWTH SYSTEM / LIVE INTELLIGENCE</span>
          <h2>Traffic & Google Discovery</h2>
          <p>Understand real public-page visits, referral sources and Google Search performance. Automated checks and simulated journeys never enter genuine visitor totals.</p>
          <div className={styles.status}><i /> {data?.settings.trackingEnabled ? "First-party analytics enabled" : "First-party analytics paused"}</div>
        </div>
        <div className={styles.actions}>
          <button className={styles.button} onClick={() => void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button>
          <button className={styles.button + " " + styles.primary} onClick={() => void syncSearchConsole()} disabled={syncing || !data?.searchConsole.configured}>
            <Search size={14}/> {syncing ? "Syncing…" : "Sync Google Search Console"}
          </button>
        </div>
      </section>

      {notice && <div className={styles.notice} role="status">{notice}</div>}
      {loading && !data ? <section className={styles.card}><div className={styles.empty}>Loading traffic intelligence…</div></section> : null}
      {data && analytics && (
        <>
          <section className={styles.grid}>
            <div className={styles.kpi}><small>Public page visits · 30 days</small><b>{number(analytics.pageVisits)}</b><span>Consent-based, deduplicated page visits</span></div>
            <div className={styles.kpi}><small>Visitor sessions · 30 days</small><b>{number(analytics.visitors)}</b><span>Anonymous session identifiers</span></div>
            <div className={styles.kpi}><small>Google-referred visits</small><b>{number(analytics.googleVisits)}</b><span>{number(analytics.googleOrganicVisits)} organic referrer · {number(analytics.googleAdsVisits)} paid-tagged</span></div>
            <div className={styles.kpi}><small>Google Search clicks</small><b>{number(search?.clicks || 0)}</b><span>{number(search?.impressions || 0)} impressions in Search Console</span></div>
          </section>

          <section className={styles.columns}>
            <div className={styles.card}>
              <div className={styles.cardHead}><div><h3>Public traffic activity</h3><p>Daily consented page visits · last 14 active days</p></div><Activity size={17}/></div>
              {chart.length ? <div className={styles.chart}>{chart.map((row) => <div className={styles.barWrap} key={row.day} title={row.day + ": " + row.count + " visits"}><div className={styles.bar} style={{ height: row.height + "%" }} /><small>{row.day.slice(5)}</small></div>)}</div> : <div className={styles.empty}>No consented public-page visits have been recorded yet.</div>}
            </div>
            <div className={styles.card}>
              <div className={styles.cardHead}><div><h3>Acquisition sources</h3><p>Referrer and campaign attribution · 30 days</p></div><Globe2 size={17}/></div>
              {analytics.sourceBreakdown.length ? <div className={styles.list}>{analytics.sourceBreakdown.map((row) => <div className={styles.listRow} key={row.source}><span>{sourceName[row.source] || row.source}</span><b>{number(row.count)}</b></div>)}</div> : <div className={styles.empty}>Source data will appear as visitors opt in to analytics.</div>}
            </div>
          </section>

          <section className={styles.columns}>
            <div className={styles.card}>
              <div className={styles.cardHead}><div><h3>Google Search performance</h3><p>Search Console data · last successful sync</p></div><TrendingUp size={17}/></div>
              <div className={styles.grid}>
                <div className={styles.kpi}><small>Impressions</small><b>{number(search?.impressions || 0)}</b></div>
                <div className={styles.kpi}><small>Click-through rate</small><b>{percent(search?.ctr || 0)}</b></div>
                <div className={styles.kpi}><small>Average position</small><b>{search?.averagePosition ? search.averagePosition.toFixed(1) : "—"}</b></div>
                <div className={styles.kpi}><small>Organic clicks</small><b>{number(search?.clicks || 0)}</b></div>
              </div>
              {!data.searchConsole.configured && <div className={styles.warning}>Google Search Console is not connected yet. Configure a Google service account in Vercel production environment variables: <b>GOOGLE_SEARCH_CONSOLE_CLIENT_EMAIL</b> and <b>GOOGLE_SEARCH_CONSOLE_PRIVATE_KEY</b>. Then grant that service account access to the <b>{data.searchConsole.property}</b> property. No credentials belong in this dashboard or database.</div>}
              {data.searchConsole.configured && !search?.impressions && <div className={styles.warning}>Connection credentials are present. Run a sync to retrieve available Search Console data. Google may delay recent query data by several days.</div>}
              <div className={styles.list} style={{ marginTop: 12 }}>
                {(search?.queries || []).slice(0, 8).map((row: any, index: number) => <div className={styles.listRow} key={row.query + row.page + index}><span>{row.query}<br/><small>{row.page}</small></span><b>{number(row.clicks)} clicks · {number(row.impressions)} impr. · pos. {Number(row.position || 0).toFixed(1)}</b></div>)}
              </div>
            </div>
            <div className={styles.card}>
              <div className={styles.cardHead}><div><h3>Most visited public pages</h3><p>Deduplicated visits by page path</p></div><BarChart3 size={17}/></div>
              {analytics.topPages.length ? <div className={styles.list}>{analytics.topPages.map((row) => <div className={styles.listRow} key={row.page}><span>{row.page}</span><b>{number(row.count)}</b></div>)}</div> : <div className={styles.empty}>Public page activity will appear here.</div>}
            </div>
          </section>

          <section className={styles.card}>
            <div className={styles.cardHead}><div><h3>Discovery engine settings</h3><p>Configure the keyword portfolio and public pages to monitor. Search ranking data comes from Search Console, not automated search clicks.</p></div><Settings2 size={17}/></div>
            <div className={styles.form}>
              <label className={styles.toggle}><span><b>Anonymous public analytics</b><small>Pause or resume first-party traffic collection. Visitors must opt in through the public-site consent prompt.</small></span><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /></label>
              <div className={styles.field}><label htmlFor="zynth-search-console-property">Google Search Console property</label><input id="zynth-search-console-property" value={property} onChange={(event) => setProperty(event.target.value)} placeholder="sc-domain:zynth.devs.surf" /><small>Enter the exact Search Console property. URL-prefix properties such as https://zynth.devs.surf/ are supported.</small></div>
              <div className={styles.columns}>
                <div className={styles.field}><label htmlFor="zynth-traffic-keywords">Target Google keywords</label><textarea id="zynth-traffic-keywords" value={keywords} onChange={(event) => setKeywords(event.target.value)} placeholder={"investment education\nstructured savings\nportfolio management"} /><small>One keyword or phrase per line. Search Console query rows are filtered against these terms when syncing. Up to 100 targets.</small></div>
                <div className={styles.field}><label htmlFor="zynth-traffic-pages">Public pages in reporting scope</label><textarea id="zynth-traffic-pages" value={pages} onChange={(event) => setPages(event.target.value)} placeholder={"/\n/about\n/how-it-works"} /><small>Use * to include every public page, or list selected paths (one per line). Private app and admin paths are always excluded.</small></div>
              </div>
              <div className={styles.actions}><button className={styles.button + " " + styles.primary} onClick={() => void saveSettings()} disabled={saving}>{saving ? "Saving…" : "Save discovery settings"}</button></div>
            </div>
          </section>
          <div className={styles.warning}><b>Measurement note:</b> {data.note} These are not Google ranking signals by themselves. Search Console clicks, impressions and average position are the authoritative search-performance metrics. The analytics prompt is optional; declining it prevents first-party analytics collection.</div>
        </>
      )}
    </div>
  );
}
