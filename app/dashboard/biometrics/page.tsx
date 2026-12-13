"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Camera, CheckCircle2, CircleHelp, LockKeyhole, RefreshCw, UserCheck } from "lucide-react";

type BioCoreStatus = {
  enabled?: boolean;
  enrollmentEnabled?: boolean;
  verificationEnabled?: boolean;
  inferenceEnabled?: boolean;
  release?: string;
  consentFlowEnabled?: boolean;
};

type ConsentData = {
  notice: {
    noticeVersion: string;
    purpose: string;
    noticeBody: string;
    noticeDigest: string;
    policyVersion: string;
    publishedAt: string;
  } | null;
  state: {
    state: "not_consented" | "consented" | "declined" | "withdrawn";
    purpose: string;
    noticeVersion?: string | null;
    policyVersion?: string | null;
    consentedAt?: string | null;
    withdrawnAt?: string | null;
    updatedAt?: string | null;
  };
};

export default function BiometricsPage() {
  const [status, setStatus] = useState<BioCoreStatus | null>(null);
  const [consent, setConsent] = useState<ConsentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [consentError, setConsentError] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionMessage, setActionMessage] = useState("");

  async function refresh() {
    setLoading(true);
    setError("");
    setConsentError("");
    try {
      const [statusResponse, consentResponse] = await Promise.all([
        fetch("/api/biocore/status", { cache: "no-store" }),
        fetch("/api/biocore/consent", { cache: "no-store" })
      ]);
      if (!statusResponse.ok) {
        throw new Error(statusResponse.status === 401
          ? "Sign in again to view biometric security settings."
          : "Biometric security status is temporarily unavailable.");
      }
      setStatus(await statusResponse.json());
      if (consentResponse.ok) {
        setConsent(await consentResponse.json());
      } else {
        setConsent(null);
        setConsentError("The consent ledger is not connected in this environment yet. Consent collection remains unavailable.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load biometric security status.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  async function recordConsent(decision: "granted" | "declined") {
    if (!consent?.notice || !status?.consentFlowEnabled || submitting) return;
    setSubmitting(true);
    setActionMessage("");
    try {
      const response = await fetch("/api/biocore/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          noticeVersion: consent.notice.noticeVersion,
          idempotencyKey: crypto.randomUUID()
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (payload.error === "RECENT_AUTH_REQUIRED") {
          throw new Error("Please sign in again before changing biometric consent.");
        }
        throw new Error(payload.error === "CONSENT_NOTICE_STALE"
          ? "The consent notice changed. Refresh this page and review the latest version."
          : "Your consent choice could not be recorded. Please try again.");
      }
      setActionMessage(decision === "granted"
        ? "Your consent choice was recorded. Biometric enrolment is still locked and no face data has been collected."
        : "Your decision to decline was recorded. Any pending or active biometric enrolment has been revoked.");
      await refresh();
    } catch (e) {
      setActionMessage(e instanceof Error ? e.message : "Unable to record your choice.");
    } finally {
      setSubmitting(false);
    }
  }

  async function withdrawConsent() {
    if (submitting) return;
    setSubmitting(true);
    setActionMessage("");
    try {
      const response = await fetch("/api/biocore/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey: crypto.randomUUID() })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (payload.error === "RECENT_AUTH_REQUIRED") {
          throw new Error("Please sign in again before withdrawing biometric consent.");
        }
        throw new Error("Consent withdrawal could not be completed. Please try again.");
      }
      setActionMessage("Your consent has been withdrawn. Biometric enrolments and pending challenges have been revoked.");
      await refresh();
    } catch (e) {
      setActionMessage(e instanceof Error ? e.message : "Unable to withdraw consent.");
    } finally {
      setSubmitting(false);
    }
  }

  // This release gate is intentionally independent of the consent flow. Consent
  // recording alone must never unlock camera capture, template creation or matching.
  const canEnableBiometrics = false;
  const consentState = consent?.state.state ?? "not_consented";
  const canRecordConsent = Boolean(status?.consentFlowEnabled && consent?.notice && consentState !== "consented");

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
          <h2>Not yet available</h2>
          <p>ZYNTH is preparing this feature. No camera capture, face analysis, biometric template creation or matching is currently active.</p>
          <div className="account-note">
            <b>Your choice comes first.</b>
            <p>Biometric verification will be optional. Declining or withdrawing consent will not remove access to ordinary account verification methods.</p>
          </div>
          <button type="button" className="fund-btn secondary-dark" disabled={!canEnableBiometrics} aria-describedby="biocore-activation-note">Enable biometric verification</button>
          <p id="biocore-activation-note" className="muted">Activation remains locked until encryption and key deletion, liveness protection, model evaluation and independent security checks are complete.</p>
          {loading && <div className="security-loading"><RefreshCw className="spin" size={18} /> Checking feature availability…</div>}
          {error && <div className="notice" role="status">{error}</div>}
          {!loading && !error && <span className="security-coming">IN DEVELOPMENT</span>}
        </section>

        <section className="panel">
          <span className="muted">CONSENT RECORD</span>
          <h2>Consent and withdrawal</h2>
          <p className="muted">Your choice is recorded separately from biometric enrolment. Recording consent does not activate camera access or biometric processing.</p>
          <div className="security-item">
            <UserCheck size={18} />
            <div>
              <b>Current status</b>
              <small>{consentState === "consented" ? "Consent recorded" : consentState === "declined" ? "You declined biometric verification" : consentState === "withdrawn" ? "Consent withdrawn" : "No consent recorded"}</small>
            </div>
            <CheckCircle2 size={17} />
          </div>
          {consent?.notice ? (
            <div className="account-note">
              <b>Notice {consent.notice.noticeVersion}</b>
              <p className="consent-notice-body" style={{ whiteSpace: "pre-wrap" }}>{consent.notice.noticeBody}</p>
              {canRecordConsent ? (
                <div className="flex flex-wrap gap-2 mt-3">
                  <button type="button" className="fund-btn" onClick={() => void recordConsent("granted")} disabled={submitting}>
                    {submitting ? "Saving…" : "I agree"}
                  </button>
                  <button type="button" className="fund-btn secondary-dark" onClick={() => void recordConsent("declined")} disabled={submitting}>
                    I decline
                  </button>
                </div>
              ) : (
                <p className="muted">Consent collection is not open yet. You can review the notice, but no choice will be submitted until the consent release gate is enabled.</p>
              )}
            </div>
          ) : (
            <div className="account-note">
              <b>Consent notice not published</b>
              <p>An approved, versioned privacy notice has not yet been published. Consent collection is therefore unavailable.</p>
            </div>
          )}
          {consentState === "consented" && (
            <button type="button" className="fund-btn secondary-dark" onClick={() => void withdrawConsent()} disabled={submitting}>
              {submitting ? "Withdrawing…" : "Withdraw consent"}
            </button>
          )}
          {consentError && <div className="notice" role="status">{consentError}</div>}
          {actionMessage && <div className="notice" role="status">{actionMessage}</div>}
        </section>

        <section className="panel">
          <span className="muted">PRIVACY & CONTROL</span>
          <h2>What to expect</h2>
          <div className="security-item"><UserCheck size={18} /><div><b>Explicit consent</b><small>You will see what is processed, why it is needed, and how long information is retained before choosing whether to enrol.</small></div><CheckCircle2 size={17} /></div>
          <div className="security-item"><LockKeyhole size={18} /><div><b>Protected biometric templates</b><small>Raw camera media should not be retained. Any approved template must be envelope-encrypted and accessible only through a restricted server-side path.</small></div><CheckCircle2 size={17} /></div>
          <div className="security-item"><CircleHelp size={18} /><div><b>An alternative remains available</b><small>You can continue using supported non-biometric account verification if you do not want to enrol.</small></div><CheckCircle2 size={17} /></div>
          <div className="account-note">Never share a face scan, one-time code, password or recovery code with anyone claiming to provide ZYNTH support.</div>
        </section>
      </div>
    </section>
  );
}
