"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Download, ExternalLink, FileArchive, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";

type AndroidRelease = {
  version: string;
  fileName: string;
  fileSize: number;
  updatedAt: string | null;
  source?: string;
};

type ReleaseResponse = { available: boolean; release: AndroidRelease | null };

const WORKFLOW_URL = "https://github.com/workonuohahq/zynth/actions/workflows/native-release.yml";
const RELEASES_URL = "https://github.com/workonuohahq/zynth/releases/latest";

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "—";
  return value >= 1024 * 1024 ? `${(value / (1024 * 1024)).toFixed(1)} MB` : `${Math.ceil(value / 1024)} KB`;
}

export default function AdminPwa() {
  const [release, setRelease] = useState<AndroidRelease | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/pwa/android", { cache: "no-store" });
      const payload = (await response.json()) as ReleaseResponse;
      if (!response.ok) throw new Error("Could not load the published Android release.");
      setRelease(payload.release || null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load the published Android release.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  return (
    <section className="admin-section admin-pwa">
      <div className="admin-pwa-hero">
        <div className="admin-pwa-hero-icon"><Smartphone size={23}/></div>
        <div>
          <span className="muted">APP DISTRIBUTION</span>
          <h2>ZYNTH app releases</h2>
          <p>Android packages are built, signed and published directly to GitHub Releases. Supabase remains responsible for application data and authentication, not APK file hosting.</p>
        </div>
        <span className="admin-pwa-secure"><ShieldCheck size={13}/> SIGNED RELEASES</span>
      </div>

      <div className="admin-pwa-grid">
        <section className="admin-card admin-pwa-upload">
          <div className="admin-card-head">
            <div>
              <span className="muted">PUBLISH A NEW VERSION</span>
              <h3>Build & publish Android APK</h3>
              <p>Start the signed release workflow. It builds the complete universal APK and automatically attaches the APK and its SHA-256 checksum to a GitHub Release.</p>
            </div>
          </div>
          <div className="admin-pwa-release-steps">
            <div><b>01</b><span><strong>Start the build</strong><small>Open the release workflow and choose Run workflow on main.</small></span></div>
            <div><b>02</b><span><strong>Automatic verification</strong><small>Signing, ZYNTH package identity and file integrity are checked.</small></span></div>
            <div><b>03</b><span><strong>Automatic publication</strong><small>The APK and checksum appear in the latest GitHub Release and on the install page.</small></span></div>
          </div>
          <a className="admin-pwa-publish" href={WORKFLOW_URL} target="_blank" rel="noreferrer"><Smartphone size={16}/> Open Android release workflow <ExternalLink size={14}/></a>
          <p className="admin-pwa-hint">No manual APK upload, Base64 conversion, extra storage account or new secret is required. Existing Android signing secrets remain in use. The complete universal APK is retained; there is no 50 MB upload restriction.</p>
          {error && <p className="admin-pwa-error" role="alert"><AlertCircle size={15}/>{error}</p>}
        </section>

        <section className="admin-card admin-pwa-current">
          <div className="admin-card-head">
            <div>
              <span className="muted">LIVE DOWNLOAD</span>
              <h3>Latest published Android version</h3>
              <p>This is the release currently delivered by the ZYNTH install page.</p>
            </div>
            <button className="ghost" type="button" onClick={load} disabled={loading}><RefreshCw size={14} className={loading ? "spin" : ""}/> Refresh</button>
          </div>
          {loading ? <div className="admin-pwa-empty">Checking GitHub Releases…</div> : release ? <div className="admin-pwa-release">
            <div className="admin-pwa-release-mark"><Download size={20}/></div>
            <div>
              <span className="admin-pwa-live"><i/> PUBLISHED</span>
              <h3>Version {release.version}</h3>
              <p>{release.fileName}</p>
              <small>{formatBytes(Number(release.fileSize))} · {release.updatedAt ? `Published ${new Date(release.updatedAt).toLocaleString("en-NG")}` : "Publication date unavailable"}</small>
            </div>
            <a className="admin-pwa-test-link" href="/api/pwa/android?download=1"><Download size={14}/> Test download</a>
          </div> : <div className="admin-pwa-empty"><FileArchive size={24}/><b>No Android APK published yet</b><p>Run the signed Android release workflow. The PWA remains available while the first GitHub Release is prepared.</p></div>}
          <a className="admin-pwa-test-link admin-pwa-releases-link" href={RELEASES_URL} target="_blank" rel="noreferrer">View all Android releases <ExternalLink size={13}/></a>
          {release && <p className="admin-pwa-notice"><CheckCircle2 size={15}/> {release.source === "github" ? "The public install page is using the latest GitHub Release asset." : "The previous Supabase-hosted APK remains available until the first GitHub release is published."}</p>}
        </section>
      </div>
    </section>
  );
}
