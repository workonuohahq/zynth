"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Camera, CheckCircle2, CircleHelp, LockKeyhole, RefreshCw, ShieldCheck, UserCheck } from "lucide-react";

type BioCoreStatus = {
  enabled?: boolean;
  enrollmentEnabled?: boolean;
  verificationEnabled?: boolean;
  inferenceEnabled?: boolean;
  release?: string;
  consentFlowEnabled?: boolean;
};

export default function BiometricsPage() {
  const [status, setStatus] = useState<BioCoreStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/biocore/status", { cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 401 ? "Sign in again to view biometric security settings." : "Biometric security status is temporarily unavailable.");
      setStatus(await response.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load biometric security status.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  const capabilitiesReady = Boolean(status?.enabled && status?.enrollmentEnabled && status?.verificationEnabled && status?.inferenceEnabled);
  const canEnable = Boolean(capabilitiesReady && status?.consentFlowEnabled);

  return (
    <section className="dashboard-content">
      <header className="dashboard-header">
        <div>
          <Link href="/dashboard/account" className="text-action"><ArrowLeft size={14} /> Back to account</Link>
          <span className="eyebrow">ZYNTH / ACCOUNT SECURITY</span>
          <h1>Biometric security.</h1>
          <p>Manage optional face-based identity verification for your ZYNTH account.</p>
        </div>
        <button className="fund-btn secondary-dark" onClick={refresh} disabled={loading}><RefreshCw size={16} className={loading ? "spin" : ""} /> Refresh</button>
      </header>

      <div className="account-page-grid">
        <section className="panel profile-card">
          <div className="profile-avatar"><Camera size={24} /></div>
          <span className="muted">BIOMETRIC VERIFICATION</span>
          <h2>{canEnable ? "Available to set up" : "Not yet available"}</h2>
          <p>{canEnable
            ? "Biometric verification is ready for an explicit consent step. No biometric information is collected until you review the notice and affirmatively agree."
            : "ZYNTH is preparing this feature. No camera capture, face analysis, biometric template creation or matching is currently active."}</p>
          <div className="account-note">
            <b>{canEnable ? "Your choice comes first." : "Your account remains protected."}</b>
            <p>Biometric verification will be optional. Declining or withdrawing consent will not remove access to ordinary account verification methods.</p>
          </div>
          <button type="button" className="fund-btn secondary-dark" disabled={!canEnable} aria-describedby="biocore-activation-note">Enable biometric verification</button>\n          <p id="biocore-activation-note" className="muted">{canEnable ? "Review the consent notice before proceeding." : "Activation is locked until consent recording, secure enrolment, liveness protection and independent security checks are complete."}</p>\n          {loading && <div className="security-loading"><RefreshCw className="spin" size={18} /> Checking feature availability…</div>}
          {error && <div className="notice" role="status">{error}</div>}
          {!loading && !error && <span className={canEnable ? "security-current" : "security-coming"}>{canEnable ? "READY FOR CONSENT" : "IN DEVELOPMENT"}</span>}
        </section>

        <section className="panel">
          <span className="muted">PRIVACY & CONTROL</span>
          <h2>What to expect</h2>
          <div className="security-item"><UserCheck size={18} /><div><b>Explicit consent</b><small>You will see what is processed, why it is needed, and how long information is retained before choosing whether to enrol.</small></div><CheckCircle2 size={17} /></div>
          <div className="security-item"><LockKeyhole size={18} /><div><b>Protected biometric templates</b><small>Raw camera media should not be retained. Any approved template must be encrypted and accessible only through a restricted server-side path.</small></div><CheckCircle2 size={17} /></div>
          <div className="security-item"><CircleHelp size={18} /><div><b>An alternative remains available</b><small>You can continue using supported non-biometric account verification if you do not want to enrol.</small></div><CheckCircle2 size={17} /></div>
          <div className="account-note">Never share a face scan, one-time code, password or recovery code with anyone claiming to provide ZYNTH support.</div>
        </section>
      </div>
    </section>
  );
}
