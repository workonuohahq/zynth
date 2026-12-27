"use client";

import { useEffect, useState } from "react";
import { Activity, CheckCircle2, ExternalLink, LoaderCircle, Save, ShieldCheck, Trash2 } from "lucide-react";
import "./admin-analytics-settings.css";

type AnalyticsSettings = { measurementId: string; updatedAt: string | null };

export default function AdminAnalyticsSettings() {
  const [measurementId, setMeasurementId] = useState("");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/analytics", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load analytics settings.");
      const settings = result.settings as AnalyticsSettings;
      setMeasurementId(settings?.measurementId || "");
      setUpdatedAt(settings?.updatedAt || null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load analytics settings.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function save() {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/analytics", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ measurementId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save analytics settings.");
      setMeasurementId(result.settings.measurementId || "");
      setUpdatedAt(result.settings.updatedAt || null);
      window.dispatchEvent(new CustomEvent("zynth-analytics-config-updated", { detail: { measurementId: result.settings.measurementId || "" } }));
      setMessage(result.settings.measurementId ? "Google Analytics is configured. Tracking will start for visitors who accept analytics." : "Google Analytics has been disabled.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save analytics settings.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="zga-loading"><LoaderCircle size={18} className="zga-spin"/> Loading analytics settings…</div>;

  return (
    <div className="zga-wrap">
      <div className="zga-hero">
        <div className="zga-icon"><Activity size={21}/></div>
        <div><span className="zga-kicker">MEASUREMENT & INSIGHTS</span><h2>Google Analytics 4</h2><p>Connect ZYNTH to your GA4 property. Public pages and app navigation are measured after a visitor accepts analytics.</p></div>
        <span className={measurementId ? "zga-status connected" : "zga-status"}><i/>{measurementId ? "READY" : "NOT CONNECTED"}</span>
      </div>

      <section className="zga-card">
        <div className="zga-card-head"><div><h3>Measurement connection</h3><p>Paste the GA4 Measurement ID from your Google Analytics web data stream.</p></div><ShieldCheck size={18}/></div>
        <label className="zga-field"><span>GA4 Measurement ID</span><input value={measurementId} onChange={(event) => { setMeasurementId(event.target.value.toUpperCase()); setMessage(""); }} placeholder="G-XXXXXXXXXX" autoCapitalize="characters" autoCorrect="off" spellCheck={false} inputMode="text" maxLength={12}/><small>Format: G- followed by 10 letters or numbers. No API key or OAuth credentials are needed.</small></label>
        <div className="zga-actions">
          <button type="button" className="zga-save" onClick={save} disabled={saving}><Save size={15}/>{saving ? "Saving…" : "Save measurement ID"}</button>
          {measurementId && <button type="button" className="zga-clear" onClick={() => { setMeasurementId(""); setMessage(""); }} disabled={saving}><Trash2 size={14}/> Clear ID</button>}
          <a href="https://analytics.google.com/analytics/web/" target="_blank" rel="noreferrer">Open Google Analytics <ExternalLink size={13}/></a>
        </div>
        {error && <div className="zga-feedback error">{error}</div>}
        {message && <div className="zga-feedback success"><CheckCircle2 size={15}/>{message}</div>}
        <div className="zga-foot"><span>{measurementId ? "Measurement ID saved" : "No measurement ID saved"}</span><span>{updatedAt ? "Last saved " + new Date(updatedAt).toLocaleString() : "Not configured yet"}</span></div>
      </section>

      <div className="zga-info"><ShieldCheck size={17}/><div><b>Privacy-first collection</b><p>Analytics does not load before consent. Visitors can accept or reject analytics and reopen their privacy choices later. ZYNTH sends page-view events only; it does not send names, email addresses, account IDs, form values, payment data or investment details.</p></div></div>
      <div className="zga-note">After saving, Google Analytics may take some time to show incoming data. Use the GA4 Realtime report to verify activity after accepting analytics on the live site. For accurate single-page-app counts, turn off “Page changes based on browser history events” in the web stream’s Enhanced Measurement settings; ZYNTH sends its own privacy-safe page views. Before enabling, ensure the published Privacy Policy explains GA4, analytics cookies, Google’s processing and how visitors can withdraw consent.</div>
    </div>
  );
}
