"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Download, FileArchive, RefreshCw, ShieldCheck, Smartphone, UploadCloud } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Release = { platform: string; version: string; file_name: string; file_size: number; updated_at: string };

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "—";
  return value >= 1024 * 1024 ? `${(value / (1024 * 1024)).toFixed(1)} MB` : `${Math.ceil(value / 1024)} KB`;
}

export default function AdminPwa() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [release, setRelease] = useState<Release | null>(null);
  const [version, setVersion] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/pwa", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load PWA release.");
      setRelease(payload.release || null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load PWA release.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function publish() {
    if (!file || !version.trim()) {
      setError("Choose an APK file and enter its version.");
      return;
    }
    if (!file.name.toLowerCase().endsWith(".apk") || file.size <= 0 || file.size > 50 * 1024 * 1024) {
      setError("Choose a valid APK file no larger than 200 MB.");
      return;
    }

    setUploading(true);
    setError("");
    setNotice("Preparing a secure upload…");
    try {
      const prepareResponse = await fetch("/api/admin/pwa", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "prepare", version: version.trim(), fileName: file.name, fileSize: file.size }),
      });
      const prepared = await prepareResponse.json();
      if (!prepareResponse.ok) throw new Error(prepared.error || "Could not prepare the upload.");

      setNotice("Uploading APK to secure app storage…");
      const supabase = createSupabaseBrowserClient();
      const { error: uploadError } = await supabase.storage
        .from(prepared.bucket)
        .uploadToSignedUrl(prepared.path, prepared.token, file, {
          contentType: prepared.contentType,
        });
      if (uploadError) throw uploadError;

      setNotice("Verifying and publishing the release…");
      const publishResponse = await fetch("/api/admin/pwa", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "publish",
          path: prepared.path,
          version: version.trim(),
          fileName: file.name,
          fileSize: file.size,
        }),
      });
      const published = await publishResponse.json();
      if (!publishResponse.ok) throw new Error(published.error || "The APK uploaded but could not be published.");
      setNotice(`Android app version ${published.version} is now published.`);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "APK upload failed.");
      setNotice("");
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="admin-section admin-pwa">
      <div className="admin-pwa-hero">
        <div className="admin-pwa-hero-icon"><Smartphone size={23}/></div>
        <div><span className="muted">APP DISTRIBUTION</span><h2>ZYNTH PWA & Android app</h2><p>Publish the Android APK independently of website deployments. iPhone and desktop users receive device-specific web installation guidance.</p></div>
        <span className="admin-pwa-secure"><ShieldCheck size={13}/> ADMIN CONTROLLED</span>
      </div>

      <div className="admin-pwa-grid">
        <section className="admin-card admin-pwa-upload">
          <div className="admin-card-head"><div><span className="muted">ANDROID RELEASE</span><h3>Upload app package</h3><p>Only a signed, release-ready Android APK should be published. The upload goes directly to managed storage; it is not committed to GitHub.</p></div></div>
          <label className="admin-pwa-label" htmlFor="pwa-apk-version">Release version</label>
          <input id="pwa-apk-version" className="admin-pwa-input" value={version} onChange={(event) => setVersion(event.target.value)} placeholder="e.g. 1.0.0" maxLength={40} disabled={uploading}/>
          <label className="admin-pwa-label" htmlFor="pwa-apk-file">Android APK file</label>
          <input ref={inputRef} id="pwa-apk-file" className="admin-pwa-file" type="file" accept=".apk,application/vnd.android.package-archive" onChange={(event) => setFile(event.target.files?.[0] || null)} disabled={uploading}/>
          {file && <div className="admin-pwa-file-meta"><FileArchive size={17}/><span><b>{file.name}</b><small>{formatBytes(file.size)}</small></span></div>}
          <button className="admin-pwa-publish" type="button" onClick={publish} disabled={uploading || !file || !version.trim()}>{uploading ? <RefreshCw size={16} className="spin"/> : <UploadCloud size={16}/>} {uploading ? "Publishing release…" : "Upload & publish APK"}</button>
          {notice && <p className="admin-pwa-notice" role="status"><CheckCircle2 size={15}/>{notice}</p>}
          {error && <p className="admin-pwa-error" role="alert"><AlertCircle size={15}/>{error}</p>}
          <small className="admin-pwa-hint">Maximum file size: 50 MB (the current Supabase Free plan limit). The previous APK is removed after a successful replacement to conserve storage. Publishing a new release replaces the previous download. Android may still ask the user to approve installation from their browser or file manager.</small>
        </section>

        <section className="admin-card admin-pwa-current">
          <div className="admin-card-head"><div><span className="muted">LIVE DOWNLOAD</span><h3>Published Android version</h3><p>This is the package currently delivered by the install page.</p></div><button className="ghost" type="button" onClick={load} disabled={loading}><RefreshCw size={14} className={loading ? "spin" : ""}/> Refresh</button></div>
          {loading ? <div className="admin-pwa-empty">Checking published release…</div> : release ? <div className="admin-pwa-release">
            <div className="admin-pwa-release-mark"><Download size={20}/></div>
            <div><span className="admin-pwa-live"><i/> PUBLISHED</span><h3>Version {release.version}</h3><p>{release.file_name}</p><small>{formatBytes(Number(release.file_size))} · Updated {new Date(release.updated_at).toLocaleString("en-NG")}</small></div>
            <a className="admin-pwa-test-link" href="/api/pwa/android?download=1"><Download size={14}/> Test download</a>
          </div> : <div className="admin-pwa-empty"><FileArchive size={24}/><b>No Android APK published</b><p>The Android download button will remain unavailable until an administrator publishes a release.</p></div>}
        </section>
      </div>
    </section>
  );
}
