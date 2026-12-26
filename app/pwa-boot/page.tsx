"use client";

import { useEffect, useState } from "react";
import { clearPwaCredential, isPwaStandalone, loadPwaCredential, pwaFetch, setPwaCredential } from "@/lib/pwa/client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type VersionCheck = {
  updateRequired: boolean;
  updateMessage: string;
  installedBuild: number;
  minimumSupportedVersionCode: number;
  latestRelease: { version: string; versionCode: number; downloadUrl: string } | null;
};

function getNextPath() {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

async function validateWithRetry(): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await pwaFetch("/api/pwa/validate", { cache: "no-store" });
      if (response.ok || [401, 403, 409].includes(response.status) || (response.status < 500 && response.status !== 429)) return response;
      if (attempt === 2) return response;
    } catch (error) {
      lastError = error;
      if (attempt === 2) break;
    }
    await new Promise(resolve => setTimeout(resolve, attempt === 0 ? 500 : 1200));
  }
  throw new Error(lastError instanceof Error ? "Secure app validation could not reach the security service. Check your connection and retry." : "Secure app validation is temporarily unavailable. Please retry.");
}

function isAndroidTwa() {
  const params = new URLSearchParams(window.location.search);
  return params.get("source") === "twa" || document.referrer.startsWith("android-app://surf.devs.zynth");
}

export default function PwaBootPage() {
  async function sessionReplaced() {
    await clearPwaCredential();
    try { await createSupabaseBrowserClient().auth.signOut({ scope: "local" }); } catch {}
    window.location.replace("/login?reason=session_replaced");
  }

  async function applyPendingAttribution() {
    const referralCode = localStorage.getItem("zynth_referral_code");
    if (referralCode) {
      const response = await pwaFetch("/api/referral", {
        method: "POST", headers: { "content-type": "application/json" },
        cache: "no-store", body: JSON.stringify({ code: referralCode })
      }).catch(() => null);
      if (response?.ok) localStorage.removeItem("zynth_referral_code");
    }
    const zpaCode = localStorage.getItem("zynth_zpa_code");
    if (zpaCode) {
      const response = await pwaFetch("/api/zpa/claim", {
        method: "POST", headers: { "content-type": "application/json" },
        cache: "no-store", body: JSON.stringify({ code: zpaCode })
      }).catch(() => null);
      if (response?.ok) localStorage.removeItem("zynth_zpa_code");
    }
  }

  const [message, setMessage] = useState("Preparing secure app access…");
  const [update, setUpdate] = useState<VersionCheck | null>(null);
  const [checking, setChecking] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      setChecking(true);
      setMessage("Preparing secure app access…");
      if (!isPwaStandalone()) {
        window.location.replace("/install?next=" + encodeURIComponent(getNextPath()));
        return;
      }

      const androidTwa = isAndroidTwa();
      const params = new URLSearchParams(window.location.search);
      const build = androidTwa ? Math.max(0, Number.parseInt(params.get("build") || "0", 10) || 0) : 0;

      if (androidTwa) {
        const nativeNotificationState = params.get("zynth_android_notifications");
        try {
          if (nativeNotificationState === "blocked") {
            window.sessionStorage.setItem("zynth-android-notifications", "blocked");
          } else {
            window.sessionStorage.removeItem("zynth-android-notifications");
          }
        } catch { /* Browser permission checks remain available if storage is unavailable. */ }
      }

      try {
        if (androidTwa) {
          try {
            const response = await fetch(`/api/pwa/version?platform=android&build=${build}`, { cache: "no-store" });
            if (response.ok) {
              const version = await response.json() as VersionCheck;
              if (cancelled) return;
              if (version.updateRequired) {
                setUpdate(version);
                setChecking(false);
                return;
              }
            } else {
              console.warn("[ZYNTH_VERSION_CHECK_UNAVAILABLE]", response.status);
            }
          } catch (error) {
            // A temporary version-service outage must not lock out every
            // existing user. Protected APIs still enforce the gate when
            // the control plane is available.
            console.warn("[ZYNTH_VERSION_CHECK_UNAVAILABLE]", error);
          }
          try { window.sessionStorage.setItem("zynth-android-build", String(build)); } catch {}
        }

        const existingToken = await loadPwaCredential();
        if (existingToken) {
          const validation = await validateWithRetry();
          if (validation.ok) {
            await applyPendingAttribution();
            if (!cancelled) window.location.replace(getNextPath());
            return;
          }
          if (validation.status === 401 || validation.status === 409) {
            await sessionReplaced();
            return;
          }
          if (validation.status !== 403) {
            throw new Error("Secure app validation is temporarily unavailable.");
          }
          await clearPwaCredential();
        }

        const headers = new Headers({ "cache-control": "no-cache" });
        if (androidTwa) {
          headers.set("x-zynth-native-platform", "android");
          headers.set("x-zynth-android-build", String(build));
        }
        const response = await fetch("/api/pwa/activate", {
          method: "POST", credentials: "include", cache: "no-store", headers
        });
        const data = await response.json().catch(() => null) as { token?: string; error?: string; code?: string } | null;
        if (!response.ok) {
          if (response.status === 401) {
            window.location.replace("/login?next=%2Fpwa-boot");
            return;
          }
          if (response.status === 409 || data?.code === "SESSION_REPLACED") {
            await sessionReplaced();
            return;
          }
          const fallback = `Activation failed (HTTP ${response.status}). Please retry.`;
          throw new Error(data?.error || fallback);
        }
        if (!data?.token) throw new Error("Credential missing");
        await setPwaCredential(data.token);
        const validation = await validateWithRetry();
        if (validation.status === 401 || validation.status === 409) {
          await sessionReplaced();
          return;
        }
        if (!validation.ok) throw new Error("ZYNTH could not verify the new device session. Please retry.");
        await applyPendingAttribution();
        if (!cancelled) window.location.replace(getNextPath());
      } catch (error) {
        if (!cancelled) setMessage(error instanceof Error ? error.message : "Unable to activate ZYNTH. Please check your connection and reopen the app.");
      } finally {
        if (!cancelled) setChecking(false);
      }
    }
    void boot();
    return () => { cancelled = true; };
  }, [retry]);

  if (update?.updateRequired) {
    return (
      <main className="pwa-install-page" style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24 }}>
        <section className="pwa-install-card" role="alert" aria-live="assertive" style={{ width: "min(100%, 460px)", textAlign: "center" }}>
          <div className="pwa-brand" style={{ justifyContent: "center" }}><span className="pwa-brand-mark">Z</span><span>ZYNTH</span></div>
          <div style={{ fontSize: 42, margin: "28px 0 12px" }}>↻</div>
          <p className="pwa-eyebrow">SECURITY UPDATE REQUIRED</p>
          <h1 style={{ fontSize: 28, margin: "12px 0" }}>Update ZYNTH to continue</h1>
          <p>{update.updateMessage}</p>
          <p style={{ opacity: .75, margin: "18px 0" }}>Installed build: {update.installedBuild || "Unidentified"} · Required build: {update.minimumSupportedVersionCode}</p>
          <a className="pwa-install-btn" style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 10, textDecoration: "none", width: "100%" }} href="/api/pwa/android?download=1&update=1">
            Download official update
          </a>
          <p style={{ fontSize: 12, opacity: .65, marginTop: 18 }}>Install the downloaded APK, then reopen ZYNTH. Your account and data remain unchanged.</p>
        </section>
      </main>
    );
  }

  return <main className="pwa-install-page"><section className="pwa-install-card"><div className="pwa-brand"><span className="pwa-brand-mark">Z</span><span>ZYNTH</span></div><div className="pwa-checking"><span/>{checking ? "Checking your secure app session…" : message}</div>{!checking && <button type="button" className="pwa-install-btn" style={{ width: "100%", marginTop: 18 }} onClick={() => setRetry(value => value + 1)}>Try again</button>}</section></main>;
}
