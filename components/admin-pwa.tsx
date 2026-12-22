"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle, CheckCircle2, Clock3, Download, ExternalLink, FileArchive,
  PauseCircle, PlayCircle, RefreshCw, ShieldCheck, Smartphone, LockKeyhole
} from "lucide-react";

type AndroidRelease = {
  id: number; tagName: string; name: string; version: string; buildNumber: number;
  versionCode: number; publishedAt: string | null; releaseUrl: string;
  apk: { name: string; size: number; browser_download_url: string };
  checksum: { name: string; size: number; browser_download_url: string } | null;
  isLatest: boolean;
};

type ManagerResponse = {
  releases: AndroidRelease[];
  installationPaused: boolean;
  forceUpdateEnabled: boolean;
  minimumSupportedVersionCode: number;
  updateMessage: string;
};

const WORKFLOW_URL = "https://github.com/workonuohahq/zynth/actions/workflows/native-release.yml";
const RELEASES_URL = "https://github.com/workonuohahq/zynth/releases";

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "—";
  return value >= 1024 * 1024 ? `${(value / (1024 * 1024)).toFixed(1)} MB` : `${Math.ceil(value / 1024)} KB`;
}
function formatDate(value: string | null) {
  if (!value) return "Date unavailable";
  return new Date(value).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
}

export default function AdminPwa() {
  const [data, setData] = useState<ManagerResponse>({
    releases: [], installationPaused: false, forceUpdateEnabled: false,
    minimumSupportedVersionCode: 0,
    updateMessage: "A new version of ZYNTH is required. Please update to continue."
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/admin/pwa/releases", { cache: "no-store" });
      const payload = await response.json() as ManagerResponse & { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not load GitHub releases.");
      setData(payload);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load GitHub releases.");
    } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function postAction(body: Record<string, unknown>, success: (payload: any) => void) {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/pwa/releases", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not update release controls.");
      success(payload);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update release controls.");
    } finally { setSaving(false); }
  }

  function setInstallationPaused(paused: boolean) {
    void postAction({ action: "set_installation_paused", paused }, payload => {
      setData(current => ({ ...current, installationPaused: payload.installationPaused }));
      setNotice(paused ? "New Android installations are paused. Mandatory updates remain downloadable." : "Android installations have resumed.");
    });
  }

  function saveMandatoryUpdate() {
    void postAction({
      action: "set_mandatory_update",
      enabled: data.forceUpdateEnabled,
      minimumSupportedVersionCode: Number(data.minimumSupportedVersionCode),
      updateMessage: data.updateMessage
    }, payload => {
      setData(current => ({
        ...current,
        forceUpdateEnabled: payload.forceUpdateEnabled,
        minimumSupportedVersionCode: payload.minimumSupportedVersionCode,
        updateMessage: payload.updateMessage
      }));
      setNotice(payload.forceUpdateEnabled
        ? `Mandatory update is active. Android builds below ${payload.minimumSupportedVersionCode} are blocked.`
        : "Mandatory Android updates are disabled.");
    });
  }

  const current = data.releases.find(release => release.isLatest) || data.releases[0] || null;
  const history = data.releases.filter(release => release.id !== current?.id);

  return (
    <section className="admin-section admin-pwa">
      <div className="admin-pwa-hero">
        <div className="admin-pwa-hero-icon"><Smartphone size={23}/></div>
        <div><span className="muted">APP DISTRIBUTION</span><h2>ZYNTH App Release Manager</h2>
          <p>Release information is read directly from GitHub. New signed APKs appear here automatically; no manual APK upload is needed.</p></div>
        <span className="admin-pwa-secure"><ShieldCheck size={13}/> GITHUB CONNECTED</span>
      </div>

      <div className="admin-pwa-toolbar">
        <div><span className="muted">ANDROID INSTALLATION CONTROL</span>
          <h3>{data.installationPaused ? "New installations are paused" : "Android installation is available"}</h3>
          <p>Pausing blocks fresh installs from the public install page. Existing users can still download a mandatory update.</p></div>
        <button className={data.installationPaused ? "admin-pwa-resume" : "admin-pwa-pause"} type="button" disabled={saving || loading}
          onClick={() => setInstallationPaused(!data.installationPaused)}>
          {data.installationPaused ? <PlayCircle size={16}/> : <PauseCircle size={16}/>}
          {saving ? "Saving…" : data.installationPaused ? "Resume installations" : "Pause installations"}
        </button>
      </div>

      <section className="admin-card" style={{ marginTop: 18 }}>
        <div className="admin-card-head"><div><span className="muted">VERSION ENFORCEMENT</span>
          <h3><LockKeyhole size={17} style={{ display: "inline", verticalAlign: "middle" }}/> Mandatory Android updates</h3>
          <p>When enabled, older Android app builds are stopped at launch and shown a non-dismissible update screen. iPhone and browser users are not affected.</p>
        </div><span className={data.forceUpdateEnabled ? "admin-pwa-live" : "admin-pwa-count"}>{data.forceUpdateEnabled ? "ENFORCED" : "DISABLED"}</span></div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 16, marginTop: 16 }}>
          <label style={{ display: "grid", gap: 7 }}>
            <span className="muted">MINIMUM SUPPORTED BUILD</span>
            <input type="number" min="0" step="1" value={data.minimumSupportedVersionCode}
              onChange={event => setData(current => ({ ...current, minimumSupportedVersionCode: Number(event.target.value) }))}/>
            <small>Latest published build: {current?.versionCode ?? "No APK published"}. Build 0 disables the version threshold.</small>
          </label>
          <label style={{ display: "grid", gap: 7 }}>
            <span className="muted">UPDATE MESSAGE</span>
            <textarea rows={3} maxLength={500} value={data.updateMessage}
              onChange={event => setData(current => ({ ...current, updateMessage: event.target.value }))}/>
            <small>{data.updateMessage.length}/500 characters</small>
          </label>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16, cursor: "pointer" }}>
          <input type="checkbox" checked={data.forceUpdateEnabled}
            onChange={event => setData(current => ({ ...current, forceUpdateEnabled: event.target.checked }))}/>
          <span><b>Require the minimum version</b><small style={{ display: "block", opacity: .7 }}>Older Android builds cannot enter the protected app until updated.</small></span>
        </label>
        <button className="admin-pwa-publish" type="button" disabled={saving || loading || !current} onClick={saveMandatoryUpdate}>
          <ShieldCheck size={16}/>{saving ? "Saving controls…" : "Save mandatory-update settings"}
        </button>
        <p className="admin-pwa-hint">Safety: the server refuses to enforce a build newer than the latest published APK. Publish and test the replacement APK before raising this minimum.</p>
      </section>

      <div className="admin-pwa-grid">
        <section className="admin-card admin-pwa-current">
          <div className="admin-card-head"><div><span className="muted">CURRENT LIVE VERSION</span><h3>Latest Android release</h3>
            <p>This is the version delivered to new Android installations.</p></div>
            <button className="ghost" type="button" onClick={() => void load()} disabled={loading}><RefreshCw size={14} className={loading ? "spin" : ""}/> Refresh</button></div>
          {loading ? <div className="admin-pwa-empty">Reading GitHub Releases…</div> : current ? (
            <div className="admin-pwa-release"><div className="admin-pwa-release-mark"><Download size={20}/></div>
              <div className="admin-pwa-release-main"><span className="admin-pwa-live"><i/> CURRENT RELEASE</span>
                <h3>Version {current.version}</h3><p>{current.name}</p>
                <small>Build {current.buildNumber} · {formatBytes(current.apk.size)} · Published {formatDate(current.publishedAt)}</small>
                <div className="admin-pwa-release-links"><a href={current.apk.browser_download_url} target="_blank" rel="noreferrer"><Download size={13}/> APK</a>
                  <a href={current.releaseUrl} target="_blank" rel="noreferrer"><ExternalLink size={13}/> GitHub release</a>
                  {current.checksum && <a href={current.checksum.browser_download_url} target="_blank" rel="noreferrer">SHA-256</a>}</div>
              </div></div>
          ) : <div className="admin-pwa-empty"><FileArchive size={24}/><b>No Android APK published yet</b><p>Run the signed release workflow. The new APK will appear here automatically.</p></div>}
          <a className="admin-pwa-publish" href={WORKFLOW_URL} target="_blank" rel="noreferrer"><Smartphone size={16}/> Build & publish a new Android version <ExternalLink size={14}/></a>
          <p className="admin-pwa-hint">The workflow packages the live ZYNTH web app as a signed Trusted Web Activity, verifies package identity and signing certificate, then publishes the APK plus checksum.</p>
        </section>

        <section className="admin-card admin-pwa-history"><div className="admin-card-head"><div><span className="muted">RELEASE ARCHIVE</span>
          <h3>Previous app versions</h3><p>Older versions remain available in the GitHub archive.</p></div>
          <span className="admin-pwa-count">{history.length} {history.length === 1 ? "version" : "versions"}</span></div>
          {loading ? <div className="admin-pwa-empty">Loading version history…</div> : history.length ? (
            <div className="admin-pwa-history-list">{history.map(release => <article className="admin-pwa-history-item" key={release.id}>
              <div className="admin-pwa-history-icon"><Clock3 size={17}/></div><div className="admin-pwa-history-info">
                <b>Version {release.version}</b><small>Build {release.buildNumber} · {formatBytes(release.apk.size)}</small>
                <small>{formatDate(release.publishedAt)}</small><a href={release.apk.browser_download_url} target="_blank" rel="noreferrer"><Download size={12}/> Download archived APK</a>
              </div><div className="admin-pwa-history-actions"><a href={release.releaseUrl} target="_blank" rel="noreferrer" aria-label={`Open version ${release.version} GitHub release`}><ExternalLink size={14}/></a></div>
            </article>)}</div>
          ) : <div className="admin-pwa-empty"><FileArchive size={22}/><b>No previous versions yet</b><p>When a newer APK is published, the current version moves into this archive.</p></div>}
          <a className="admin-pwa-test-link admin-pwa-releases-link" href={RELEASES_URL} target="_blank" rel="noreferrer">Manage releases on GitHub <ExternalLink size={13}/></a>
        </section>
      </div>
      {error && <p className="admin-pwa-error" role="alert"><AlertCircle size={15}/>{error}</p>}
      {notice && <p className="admin-pwa-notice" role="status"><CheckCircle2 size={15}/>{notice}</p>}
    </section>
  );
}
