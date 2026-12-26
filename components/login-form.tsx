"use client";

import { FormEvent, useCallback, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import HumanCheck from "@/components/human-check";
import { clearPwaCredential, loadPwaCredential, pwaFetch } from "@/lib/pwa/client";

export default function LoginForm({ initialMode = "login", referralCode = "", zpaCode = "", sessionReplaced = false }: { initialMode?: "login" | "signup"; referralCode?: string; zpaCode?: string; sessionReplaced?: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [challengeId, setChallengeId] = useState("");
  const [answer, setAnswer] = useState("");
  const [challengeVersion, setChallengeVersion] = useState(0);
  const [refCode] = useState(referralCode || "");
  const [partnerCode] = useState(zpaCode || "");
  const onChallengeAnswer = useCallback((id: string, value: string) => { setChallengeId(id); setAnswer(value); }, []);

  function persistPendingAttribution(sessionUser?: any) {
    const metadata = sessionUser?.user_metadata || {};
    if (!partnerCode && !localStorage.getItem("zynth_referral_code")) {
      const code = refCode || metadata.zynth_referral_code || "";
      if (code) localStorage.setItem("zynth_referral_code", code);
    }
    if (!localStorage.getItem("zynth_zpa_code")) {
      const code = partnerCode || metadata.zynth_zpa_code || "";
      if (code) localStorage.setItem("zynth_zpa_code", code);
    }
  }

  async function applyAttribution(sessionUser?: any) {
    const metadata = sessionUser?.user_metadata || {};
    const code = partnerCode ? "" : (refCode || localStorage.getItem("zynth_referral_code") || metadata.zynth_referral_code || "");
    if (code) {
      const r = await fetch("/api/referral", { method: "POST", headers: {"content-type":"application/json"}, body: JSON.stringify({code}) }).catch(() => null);
      if (r?.ok) localStorage.removeItem("zynth_referral_code");
    }
  }

  async function applyZpaAttribution(sessionUser?: any) {
    const metadata = sessionUser?.user_metadata || {};
    const code = partnerCode || localStorage.getItem("zynth_zpa_code") || metadata.zynth_zpa_code || "";
    const r = await fetch("/api/zpa/claim", { method: "POST", headers: {"content-type":"application/json"}, body: JSON.stringify({code}) }).catch(() => null);
    if (r?.ok) localStorage.removeItem("zynth_zpa_code");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      if (partnerCode) { localStorage.removeItem("zynth_referral_code"); localStorage.setItem("zynth_zpa_code", partnerCode); }
      else if (refCode) localStorage.setItem("zynth_referral_code", refCode);
      if (mode === "login") {
        const verification = await fetch("/api/human-check/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ challengeId, answer }),
        });
        const verificationResult = await verification.json().catch(() => ({}));
        if (!verification.ok || verificationResult.ok !== true) {
          setMessage(verificationResult.error || "Complete the human verification before signing in.");
          setChallengeId("");
          setAnswer("");
          setChallengeVersion(version => version + 1);
          return;
        }
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) { setMessage(error.message); setChallengeId(""); setAnswer(""); setChallengeVersion(version => version + 1); }
        else {
          const pwaToken = await loadPwaCredential();
          if (pwaToken) {
            const sessionResponse = await pwaFetch("/api/security/session", {
              method: "POST",
              headers: { "content-type": "application/json" },
              cache: "no-store",
              body: JSON.stringify({ action: "register" })
            });
            const sessionResult = await sessionResponse.json().catch(() => ({}));
            if (!sessionResponse.ok) {
              if (sessionResponse.status === 403) {
                persistPendingAttribution(data.user);
                await clearPwaCredential();
                router.replace("/pwa-boot?next=%2Fdashboard");
                return;
              }
              await supabase.auth.signOut({ scope: "local" });
              setMessage(sessionResult.error || "We could not secure this device session. Please sign in again.");
              return;
            }
          } else {
            persistPendingAttribution(data.user);
            router.replace("/pwa-boot?next=%2Fdashboard");
            return;
          }
          await applyAttribution(data.user);
          await applyZpaAttribution(data.user);
          router.push("/dashboard");
        }
      } else {
        const response = await fetch("/api/register", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, password, fullName: name, referralCode: partnerCode ? "" : (refCode || localStorage.getItem("zynth_referral_code") || ""), zpaCode: partnerCode, challengeId, answer })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          setMessage(result.error || "We could not create your account. Please try again.");
          if (result.code === "HUMAN_CHECK_FAILED" || result.code === "HUMAN_CHECK_REQUIRED") { onChallengeAnswer("", ""); setChallengeVersion(version => version + 1); }
          return;
        }
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          setMessage("Your account has been created. Sign in with your email and password to continue.");
          setMode("login");
          return;
        }
        const pwaToken = await loadPwaCredential();
        if (pwaToken) {
          const sessionResponse = await pwaFetch("/api/security/session", {
            method: "POST",
            headers: { "content-type": "application/json" },
            cache: "no-store",
            body: JSON.stringify({ action: "register" })
          });
          const sessionResult = await sessionResponse.json().catch(() => ({}));
          if (!sessionResponse.ok) {
            if (sessionResponse.status === 403) {
              persistPendingAttribution(data.user);
              await clearPwaCredential();
              router.replace("/pwa-boot?next=%2Fdashboard");
              return;
            }
            await supabase.auth.signOut({ scope: "local" });
            setMessage(sessionResult.error || "We could not secure this device session. Please sign in again.");
            return;
          }
        } else {
          persistPendingAttribution(data.user);
          router.replace("/pwa-boot?next=%2Fdashboard");
          return;
        }
        await applyAttribution(data.user);
        await applyZpaAttribution(data.user);
        router.push("/dashboard");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to connect to ZYNTH right now.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-card">
        <div className="brand"><span className="brand-mark">Z</span><span>ZYNTH</span></div>
        <span className="eyebrow">{mode === "login" ? "SECURE ACCESS" : "CREATE YOUR ZYNTH ACCOUNT"}</span>
        <h1>{mode === "login" ? "Welcome back." : "Your next chapter starts here."}</h1>
        <p className="auth-copy">{mode === "login" ? "Sign in to access your ZYNTH workspace." : "One account. Clear visibility. Capital managed with structure."}</p>
        {mode === "login" && sessionReplaced && <div className="auth-message" role="status">This account was signed in on another device, so this device was securely signed out. Sign in again to make this your active device.</div>}
        <form onSubmit={submit}>
          {mode === "signup" && <input autoComplete="name" placeholder="Full name" value={name} onChange={e => setName(e.target.value)} required maxLength={120} />}
          <input autoComplete="email" type="email" placeholder="Email address" value={email} onChange={e => setEmail(e.target.value)} required maxLength={254} />
          <div className="auth-password-field">
            <input autoComplete={mode === "login" ? "current-password" : "new-password"} type={showPassword ? "text" : "password"} placeholder="Password (minimum 8 characters)" minLength={8} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} required />
            <button
              className="auth-password-toggle"
              type="button"
              onClick={() => setShowPassword(visible => !visible)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              title={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? (
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0112 5c5.2 0 9 4.5 10 7-.4 1-1.2 2.2-2.3 3.3M6.2 6.2C3.8 7.7 2.5 10.1 2 12c1 2.5 4.8 7 10 7 1.3 0 2.5-.3 3.6-.8"/></svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
              )}
            </button>
          </div>
          <HumanCheck key={`${mode}-${challengeVersion}`} onAnswer={onChallengeAnswer} />
          <button className="primary auth-submit" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create secure account"}</button>
        </form>
        {message && <div className="auth-message" role="alert">{message}</div>}
        <button className="switch" type="button" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setMessage(""); setChallengeId(""); setAnswer(""); setChallengeVersion(version => version + 1); }}>
          {mode === "login" ? "New to ZYNTH? Create an account" : "Already have an account? Sign in"}
        </button>
        {mode === "signup" && <p className="auth-copy" style={{fontSize:10,marginTop:14}}>By creating an account, you agree to use ZYNTH responsibly. Email confirmation is not required; keep your login details secure.</p>}
      </div>
    </main>
  );
}
