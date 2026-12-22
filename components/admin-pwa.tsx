"use client";

import { useEffect, useState } from "react";
import styles from "./admin-pwa.module.css";
import {
  AlertCircle, ArrowDownToLine, ArrowUpRight, Check, CheckCircle2, Clock3,
  ExternalLink, FileArchive, LockKeyhole, Pause, Play, RefreshCw, ShieldCheck,
  Smartphone, Sparkles, Zap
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
  releaseHistoryUnavailable?: boolean;
  githubSyncedAt?: string | null;
};
const WORKFLOW_URL = "https://github.com/workonuohahq/zynth/actions/workflows/native-release.yml";
const RELEASES_URL = "https://github.com/workonuohahq/zynth/releases";
const DEFAULT_MESSAGE = "A new version of ZYNTH is required. Please update to continue.";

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
    minimumSupportedVersionCode: 0, updateMessage: DEFAULT_MESSAGE,
    releaseHistoryUnavailable: false, githubSyncedAt: null
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load(silent = false) {
    if (!silent) setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/pwa/releases", { cache: "no-store" });
      const payload = await response.json() as ManagerResponse & { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not load GitHub releases.");
      setData(payload);
    } catch (reason) {
      // Never keep presenting a previous GitHub snapshot as current after a
      // failed refresh. Preserve the independent installation/update controls.
      setData(current => ({ ...current, releases: [], releaseHistoryUnavailable: true, githubSyncedAt: null }));
      setError(reason instanceof Error ? reason.message : "Could not load GitHub releases.");
    } finally { if (!silent) setLoading(false); }
  }
  useEffect(() => {
    void load();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void load(true);
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    const interval = window.setInterval(refreshWhenVisible, 60_000);
    return () => {
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.clearInterval(interval);
    };
  }, []);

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
      setNotice(paused ? "New Android installations are paused. Existing installations remain available." : "Android installations have resumed.");
    });
  }
  function saveMandatoryUpdate() {
    void postAction({
      action: "set_mandatory_update", enabled: data.forceUpdateEnabled,
      minimumSupportedVersionCode: Number(data.minimumSupportedVersionCode), updateMessage: data.updateMessage
    }, payload => {
      setData(current => ({ ...current, forceUpdateEnabled: payload.forceUpdateEnabled,
        minimumSupportedVersionCode: payload.minimumSupportedVersionCode, updateMessage: payload.updateMessage }));
      setNotice(payload.forceUpdateEnabled
        ? `Mandatory update is active for Android builds below ${payload.minimumSupportedVersionCode}.`
        : "Mandatory Android updates are disabled.");
    });
  }

  const current = data.releases.find(release => release.isLatest) || data.releases[0] || null;
  const history = data.releases.filter(release => release.id !== current?.id);
  const minimumInvalid = !Number.isSafeInteger(Number(data.minimumSupportedVersionCode))
    || Number(data.minimumSupportedVersionCode) < 0
    || (data.forceUpdateEnabled && Number(data.minimumSupportedVersionCode) < 1)
    || (!!current && data.forceUpdateEnabled && Number(data.minimumSupportedVersionCode) > current.versionCode);

  return (
    <section className={styles.root}>
      <header className={styles.hero}>
        <div className={styles.heroTop}>
          <div className={styles.brandIcon}><Smartphone size={22}/></div>
          <span className={styles.connection}><span/> RELEASE PIPELINE CONNECTED</span>
        </div>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}><Sparkles size={13}/> APP DISTRIBUTION CONTROL</span>
          <h2>Release with confidence.</h2>
          <p>One place to publish Android builds, manage installation availability and protect users with carefully controlled updates.</p>
        </div>
        <div className={styles.heroFoot}>
          <span><ShieldCheck size={15}/> Signed release verification</span>
          <span><Zap size={15}/> GitHub-powered delivery</span>
          <span><LockKeyhole size={15}/> Controlled rollout</span>
        </div>
      </header>

      <div className={styles.sectionHeading}>
        <div><span className={styles.eyebrow}>CONTROL CENTRE</span><h3>Distribution overview</h3></div>
        <div>
          <button className={styles.refresh} type="button" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} className={loading ? styles.spin : ""}/> Refresh data
          </button>
          <p className={styles.helper} aria-live="polite">
            {data.githubSyncedAt ? `GitHub synced ${formatDate(data.githubSyncedAt)} · auto-refreshes every minute`
              : data.releaseHistoryUnavailable ? "GitHub release history is currently unavailable"
              : "Connecting to GitHub release history…"}
          </p>
        </div>
      </div>

      <div className={styles.metrics}>
        <article className={styles.metric}>
          <span className={styles.metricIcon}><Smartphone size={17}/></span>
          <span className={styles.metricLabel}>LATEST ANDROID BUILD</span>
          <strong>{current ? `#${current.versionCode}` : "—"}</strong>
          <small>{current ? `Version ${current.version}` : "No release published"}</small>
        </article>
        <article className={styles.metric}>
          <span className={styles.metricIcon}><ShieldCheck size={17}/></span>
          <span className={styles.metricLabel}>UPDATE PROTECTION</span>
          <strong className={data.forceUpdateEnabled ? styles.enabled : styles.disabled}>{data.forceUpdateEnabled ? "Active" : "Off"}</strong>
          <small>{data.forceUpdateEnabled ? `Minimum build #${data.minimumSupportedVersionCode}` : "No Android build is being blocked"}</small>
        </article>
        <article className={styles.metric}>
          <span className={styles.metricIcon}><Pause size={17}/></span>
          <span className={styles.metricLabel}>NEW INSTALLATIONS</span>
          <strong className={data.installationPaused ? styles.paused : styles.enabled}>{data.installationPaused ? "Paused" : "Open"}</strong>
          <small>{data.installationPaused ? "Fresh installs are temporarily stopped" : "Install page is accepting downloads"}</small>
        </article>
      </div>

      <section className={styles.controlCard}>
        <div className={styles.cardHeading}>
          <div className={styles.headingIcon}><Pause size={18}/></div>
          <div><span className={styles.eyebrow}>AVAILABILITY</span><h3>Installation access</h3>
            <p>Pause only new Android downloads from the public install page. This does not uninstall or disable apps already on users’ devices.</p></div>
          <span className={data.installationPaused ? styles.statusPaused : styles.statusOn}><i/>{data.installationPaused ? "PAUSED" : "AVAILABLE"}</span>
        </div>
        <div className={styles.controlFooter}>
          <span className={styles.helper}>Changes take effect on the install page immediately after saving.</span>
          <button className={data.installationPaused ? styles.secondaryAction : styles.primaryAction}
            type="button" disabled={saving || loading} onClick={() => setInstallationPaused(!data.installationPaused)}>
            {data.installationPaused ? <Play size={15}/> : <Pause size={15}/>}
            {saving ? "Saving…" : data.installationPaused ? "Resume installations" : "Pause installations"}
          </button>
        </div>
      </section>

      <section className={styles.securityCard}>
        <div className={styles.securityTop}>
          <div className={styles.headingIcon}><LockKeyhole size={18}/></div>
          <div className={styles.securityTitle}><span className={styles.eyebrow}>VERSION GOVERNANCE</span><h3>Mandatory Android updates</h3>
            <p>Require users to install a published build before continuing in the Android app. The admin account is exempt from this gate so you can always access the control panel and repair rollout settings.</p></div>
          <span className={data.forceUpdateEnabled ? styles.statusOn : styles.statusOff}><i/>{data.forceUpdateEnabled ? "ENFORCED" : "DISABLED"}</span>
        </div>
        <div className={styles.safetyNotice}><ShieldCheck size={17}/><p><b>Admin access is protected.</b> Version enforcement is skipped for verified administrators, including protected API requests. If a rollout needs to be paused or corrected, the admin panel remains reachable.</p></div>
        <div className={styles.settingsGrid}>
          <label className={styles.field}><span>Minimum supported build</span>
            <input type="number" min="0" step="1" value={data.minimumSupportedVersionCode}
              onChange={event => setData(current => ({ ...current, minimumSupportedVersionCode: Number(event.target.value) }))}/>
            <small>Latest published build: {current ? `#${current.versionCode}` : "Not available"}. The minimum cannot exceed it.</small>
          </label>
          <label className={styles.field}><span>Message shown to users</span>
            <textarea rows={3} maxLength={500} value={data.updateMessage}
              onChange={event => setData(current => ({ ...current, updateMessage: event.target.value }))}/>
            <small>{data.updateMessage.length}/500 characters</small>
          </label>
        </div>
        <label className={styles.toggleRow}>
          <input type="checkbox" checked={data.forceUpdateEnabled}
            onChange={event => setData(current => ({ ...current, forceUpdateEnabled: event.target.checked }))}/>
          <span className={styles.toggleVisual}/>
          <span className={styles.toggleCopy}><b>Enforce minimum version</b><small>Older Android builds will be directed to the official APK update.</small></span>
        </label>
        <div className={styles.controlFooter}>
          <span className={styles.helper}>Publish and test the replacement APK before enabling enforcement.</span>
          <button className={styles.primaryAction} type="button" disabled={saving || loading || (data.forceUpdateEnabled && !current) || minimumInvalid} onClick={saveMandatoryUpdate}>
            <ShieldCheck size={15}/>{saving ? "Saving settings…" : "Save update policy"}
          </button>
        </div>
      </section>

      <div className={styles.releaseGrid}>
        <section className={styles.releaseCard}>
          <div className={styles.cardHeading}>
            <div className={styles.headingIcon}><ArrowDownToLine size={18}/></div>
            <div><span className={styles.eyebrow}>LATEST PUBLISHED RELEASE</span><h3>Android release</h3><p>Verified APK delivered to new Android installations.</p></div>
          </div>
          {loading ? <div className={styles.empty}>Loading release information…</div> : current ? (
            <div className={styles.currentRelease}>
              <div className={styles.releaseVersion}><span className={styles.releaseBadge}><Check size={12}/> CURRENT</span><strong>v{current.version}</strong><span>Build {current.versionCode}</span></div>
              <p className={styles.releaseName}>{current.name}</p>
              <div className={styles.releaseMeta}><span>{formatBytes(current.apk.size)}</span><span>{formatDate(current.publishedAt)}</span></div>
              <div className={styles.releaseLinks}>
                <a href={current.apk.browser_download_url} target="_blank" rel="noreferrer"><ArrowDownToLine size={14}/> Download APK</a>
                <a href={current.releaseUrl} target="_blank" rel="noreferrer"><ExternalLink size={13}/> Release notes</a>
                {current.checksum && <a href={current.checksum.browser_download_url} target="_blank" rel="noreferrer">SHA-256</a>}
              </div>
            </div>
          ) : data.releaseHistoryUnavailable ? <div className={styles.empty}><AlertCircle size={24}/><b>Release history unavailable</b><p>GitHub could not be reached. Installation and update controls remain usable.</p></div> : <div className={styles.empty}><FileArchive size={24}/><b>No Android release yet</b><p>Run the signed release workflow to publish the first APK.</p></div>}
          <a className={styles.workflowLink} href={WORKFLOW_URL} target="_blank" rel="noreferrer"><Smartphone size={16}/> Build & publish a new Android version <ArrowUpRight size={15}/></a>
          <p className={styles.footnote}>The release workflow builds the web-powered Android app, verifies its package identity and signing certificate, then publishes the APK and checksum.</p>
        </section>

        <section className={styles.releaseCard}>
          <div className={styles.cardHeading}>
            <div className={styles.headingIcon}><Clock3 size={18}/></div>
            <div><span className={styles.eyebrow}>VERSION HISTORY</span><h3>Previous app versions</h3><p>Only currently published GitHub releases with verified ZYNTH APK assets appear here. Deleted releases disappear after the next sync.</p></div>
            <span className={styles.count}>{history.length} {history.length === 1 ? "version" : "versions"}</span>
          </div>
          {loading ? <div className={styles.empty}>Loading release history…</div> : history.length ? (
            <div className={styles.history}>{history.map(release => <article className={styles.historyItem} key={release.id}>
              <div className={styles.historyIcon}><FileArchive size={16}/></div>
              <div className={styles.historyInfo}><b>Version {release.version}</b><small>Build {release.versionCode} · {formatBytes(release.apk.size)}</small><small>{formatDate(release.publishedAt)}</small>
                <a href={release.apk.browser_download_url} target="_blank" rel="noreferrer">Download APK <ArrowUpRight size={12}/></a></div>
              <a className={styles.external} href={release.releaseUrl} target="_blank" rel="noreferrer" aria-label={`Open version ${release.version} release`}><ExternalLink size={14}/></a>
            </article>)}</div>
          ) : data.releaseHistoryUnavailable ? <div className={styles.empty}><AlertCircle size={22}/><b>History temporarily unavailable</b><p>Refresh after GitHub connectivity is restored.</p></div> : <div className={styles.empty}><FileArchive size={22}/><b>No previous versions</b><p>Older releases will appear here automatically when a new build is published.</p></div>}
          <a className={styles.archiveLink} href={RELEASES_URL} target="_blank" rel="noreferrer">Open complete GitHub release archive <ArrowUpRight size={14}/></a>
        </section>
      </div>

      {error && <p className={styles.error} role="alert"><AlertCircle size={15}/>{error}</p>}
      {notice && <p className={styles.notice} role="status"><CheckCircle2 size={15}/>{notice}</p>}
    </section>
  );
}
