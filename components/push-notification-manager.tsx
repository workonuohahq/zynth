"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BellRing, CheckCircle2, ChevronRight, ExternalLink, LoaderCircle, ShieldCheck, Smartphone, X } from "lucide-react";

type ActivationState = "checking" | "unsupported" | "available" | "denied" | "android-blocked" | "verifying" | "enabled" | "error";
type PushConfig = { publicKey?: string; error?: string };
const FINGERPRINT_KEY = "zynth-vapid-fingerprint";
function readFingerprint() {
  try { return window.localStorage.getItem(FINGERPRINT_KEY); } catch { return null; }
}
function writeFingerprint(value: string) {
  try { window.localStorage.setItem(FINGERPRINT_KEY, value); } catch { /* Storage may be disabled; the subscription key is still checked directly. */ }
}
function clearFingerprint() {
  try { window.localStorage.removeItem(FINGERPRINT_KEY); } catch { /* Ignore unavailable storage. */ }
}

function openAndroidNotificationSettings(checkOnly = false) {
  const query = checkOnly ? "?check=1" : "";
  window.location.href = "intent://notification-settings" + query + "#Intent;scheme=zynth;package=surf.devs.zynth;end";
}
function isStandalone() {
  return window.matchMedia?.("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}
function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
function hasPushSupport() {
  return "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
}
function decodeVapidKey(value: string) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}
function subscriptionMatchesVapid(subscription: PushSubscription, publicKey: string) {
  const installedKey = subscription.options.applicationServerKey;
  if (!installedKey) return false;
  const actual = new Uint8Array(installedKey);
  const expected = decodeVapidKey(publicKey);
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}
async function revokeServerSubscription(endpoint: string) {
  await fetch("/api/push/unsubscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ endpoint }),
  }).catch(() => undefined);
}

export default function PushNotificationManager() {
  const [state, setState] = useState<ActivationState>("checking");
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [message, setMessage] = useState("");
  const [showGuide, setShowGuide] = useState(false);
  const checkInFlight = useRef(false);

  const verify = useCallback(async (endpoint: string) => {
    const response = await fetch("/api/push/status?endpoint=" + encodeURIComponent(endpoint), {
      cache: "no-store", credentials: "same-origin",
    });
    const result = await response.json().catch(() => null);
    return response.ok && result?.active === true;
  }, []);

  const inspect = useCallback(async () => {
    if (typeof window === "undefined" || checkInFlight.current) return;
    checkInFlight.current = true;
    try {
      try {
        if (window.sessionStorage.getItem("zynth-android-notifications") === "blocked") {
          setState("android-blocked");
          return;
        }
      } catch { /* Browser permission checks remain available if storage is unavailable. */ }
      if (!hasPushSupport()) { setState("unsupported"); return; }
      if (Notification.permission === "denied") {
        const deniedRegistration = await navigator.serviceWorker.getRegistration("/");
        const deniedSubscription = await deniedRegistration?.pushManager.getSubscription();
        if (deniedSubscription) {
          await revokeServerSubscription(deniedSubscription.endpoint);
          await deniedSubscription.unsubscribe().catch(() => false);
        }
        setState("denied");
        return;
      }
      if (Notification.permission !== "granted") { setState("available"); return; }

      const registration = await navigator.serviceWorker.getRegistration("/") ??
        await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (!subscription) { setState("available"); return; }

      const [serverActive, configResponse] = await Promise.all([
        verify(subscription.endpoint),
        fetch("/api/push/config", { cache: "no-store", credentials: "same-origin" }),
      ]);
      const config = await configResponse.json().catch(() => ({})) as PushConfig;
      if (!configResponse.ok || !config.publicKey) {
        setState("error");
        setMessage(config.error || "ZYNTH couldn't check its notification service. Please retry.");
        return;
      }

      const fingerprint = "zynth-vapid:" + config.publicKey.slice(0, 16);
      const oldFingerprint = readFingerprint();
      if (!subscriptionMatchesVapid(subscription, config.publicKey) || (oldFingerprint && oldFingerprint !== fingerprint)) {
        await revokeServerSubscription(subscription.endpoint);
        await subscription.unsubscribe().catch(() => false);
        clearFingerprint();
        setState("available");
        setMessage("ZYNTH refreshed its notification security key. Re-enable notifications on this device to receive new alerts.");
        return;
      }

      if (serverActive) {
        writeFingerprint(fingerprint);
        setState("enabled");
        setMessage("");
      } else {
        // Do not silently override an explicit preference or a revoked server record.
        // The user confirms activation with the Enable button.
        setState("available");
      }
    } catch {
      setState("error");
      setMessage("We couldn't verify this device right now. Check your connection and retry.");
    } finally {
      checkInFlight.current = false;
    }
  }, [verify]);

  useEffect(() => {
    void inspect();
    const onFocus = () => { void inspect(); };
    const onVisible = () => { if (document.visibilityState === "visible") void inspect(); };
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void inspect();
    }, 5 * 60 * 1000);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onFocus);
    };
  }, [inspect]);

  async function activate() {
    if (busy) return;
    setBusy(true);
    checkInFlight.current = true;
    setMessage("");
    setState("verifying");
    try {
      if (!hasPushSupport()) {
        setState("unsupported");
        throw new Error("This browser doesn't support Web Push notifications.");
      }
      if (isIos() && !isStandalone()) {
        setShowGuide(true);
        setState("available");
        return;
      }

      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "available");
        if (permission === "denied") setShowGuide(true);
        throw new Error(permission === "denied"
          ? "Notifications are blocked for ZYNTH. Allow them in your browser or device settings, then retry."
          : "Notification permission wasn't granted. You can try again when you're ready.");
      }

      const configResponse = await fetch("/api/push/config", { cache: "no-store", credentials: "same-origin" });
      const config = await configResponse.json().catch(() => ({})) as PushConfig;
      if (!configResponse.ok || !config.publicKey) throw new Error(config.error || "ZYNTH's notification service is temporarily unavailable.");

      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      const fingerprint = "zynth-vapid:" + config.publicKey.slice(0, 16);
      const oldFingerprint = readFingerprint();
      if (subscription && (!subscriptionMatchesVapid(subscription, config.publicKey) || (oldFingerprint && oldFingerprint !== fingerprint))) {
        await revokeServerSubscription(subscription.endpoint);
        await subscription.unsubscribe().catch(() => false);
        subscription = null;
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: config.publicKey,
        });
      }

      const payload = subscription.toJSON();
      if (!payload.endpoint || !payload.keys?.p256dh || !payload.keys?.auth) {
        throw new Error("The browser returned an incomplete subscription. Please retry.");
      }

      const saveResponse = await fetch("/api/push/subscribe", {
        method: "POST", headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ endpoint: payload.endpoint, keys: payload.keys, userAgent: navigator.userAgent }),
      });
      const saveResult = await saveResponse.json().catch(() => ({}));
      if (!saveResponse.ok) throw new Error(saveResult.error || "ZYNTH couldn't register this device.");

      if (!await verify(payload.endpoint)) {
        throw new Error("The server hasn't confirmed this device yet. Please retry in a moment.");
      }

      writeFingerprint(fingerprint);
      setState("enabled");
      setExpanded(false);
      setShowGuide(false);
      setMessage("This device is registered and verified by ZYNTH.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to activate notifications. Please retry.");
      if (!hasPushSupport()) setState("unsupported");
      else if (Notification.permission === "denied") setState("denied");
      else setState("available");
    } finally {
      checkInFlight.current = false;
      setBusy(false);
    }
  }

  if (state === "checking") return (
    <div className="zynth-push-check" role="status"><LoaderCircle size={15} className="zynth-push-spin" /> Checking device notifications…</div>
  );
  if (state === "enabled") return null;

  const iosInstall = isIos() && !isStandalone();
  const canRequest = (state === "available" && !iosInstall) || state === "verifying";
  const androidBlocked = state === "android-blocked";
  return (
    <>
      <div className="zynth-push-reminder" role="region" aria-label="Enable ZYNTH notifications">
        <div className="zynth-push-reminder-glow" aria-hidden="true" />
        <div className="zynth-push-reminder-icon"><BellRing size={21} /></div>
        <div className="zynth-push-reminder-copy">
          <span className="zynth-push-eyebrow">DEVICE SETUP · ACTION REQUIRED</span>
          <strong>{androidBlocked ? "Turn on notifications for ZYNTH" : state === "denied" ? "Allow notifications in your device settings" : state === "unsupported" ? "Notifications aren't supported here" : iosInstall ? "Install ZYNTH to enable notifications" : "Stay in control. Stay informed."}</strong>
          <p>{androidBlocked
            ? "Android has notifications disabled for the ZYNTH app. Turn them on in Android Settings, then return and recheck this device."
            : state === "denied"
            ? "Your browser currently blocks notifications. Follow the setup guide to allow them, then verify this device."
            : state === "unsupported"
              ? "Use a supported, up-to-date browser or install ZYNTH as a Home Screen app on a supported iPhone (iOS 16.4 or later)."
              : iosInstall
                ? "On iPhone, Web Push works from a ZYNTH Home Screen web app. Add ZYNTH to your Home Screen, open it there, and enable notifications."
                : "Enable secure device alerts for important account activity, investments, withdrawals and security updates."}</p>
          <div className="zynth-push-reminder-actions">
            {androidBlocked && <button type="button" className="zynth-push-enable" onClick={() => openAndroidNotificationSettings()}>Open Android notification settings <ChevronRight size={16} /></button>}
            {canRequest && <button type="button" className="zynth-push-enable" onClick={activate} disabled={busy}>
              {busy ? <><LoaderCircle size={16} className="zynth-push-spin" /> Activating…</> : <><Bell size={16} /> Enable notifications <ChevronRight size={16} /></>}
            </button>}
            {(state === "denied" || androidBlocked || iosInstall || state === "unsupported") && <button type="button" className="zynth-push-guide-button" onClick={() => setShowGuide(true)}>View setup instructions <ExternalLink size={14} /></button>}
            {state === "error" && <button type="button" className="zynth-push-enable" onClick={() => void inspect()}>Retry verification</button>}
            <button type="button" className="zynth-push-minimize" onClick={() => setExpanded(v => !v)} aria-expanded={expanded}>{expanded ? "Minimise" : "Show details"}</button>
          </div>
          {message && <small className="zynth-push-message" role="status">{message}</small>}
        </div>
        <span className="zynth-push-required">Required</span>
      </div>

      {expanded && state !== "unsupported" && state !== "error" && (
        <div className="zynth-push-activation-scrim" role="presentation">
          <section className="zynth-push-activation-dialog" role="dialog" aria-modal="true" aria-labelledby="zynth-push-title">
            <button type="button" className="zynth-push-dialog-close" aria-label="Minimise notification setup" onClick={() => setExpanded(false)}><X size={18} /></button>
            <div className="zynth-push-dialog-orbit"><span /><span /><BellRing size={30} /></div>
            <span className="zynth-push-eyebrow">A MORE CONNECTED ZYNTH</span>
            <h2 id="zynth-push-title">Never miss what matters.</h2>
            <p>Turn on device notifications to receive important ZYNTH updates, even when the app isn't open.</p>
            <ul>
              <li><CheckCircle2 size={15} /> Deposit and withdrawal updates</li>
              <li><CheckCircle2 size={15} /> Investment and earnings activity</li>
              <li><CheckCircle2 size={15} /> Important account security alerts</li>
            </ul>
            {canRequest && <button type="button" className="zynth-push-enable zynth-push-enable-wide" onClick={activate} disabled={busy}>
              {busy ? <><LoaderCircle size={17} className="zynth-push-spin" /> Activating securely…</> : <><Bell size={17} /> Enable notifications <ChevronRight size={17} /></>}
            </button>}
            {androidBlocked && <><button type="button" className="zynth-push-enable zynth-push-enable-wide" onClick={() => openAndroidNotificationSettings()}>Open Android notification settings <ChevronRight size={16} /></button><button type="button" className="zynth-push-guide-button zynth-push-guide-wide" onClick={() => openAndroidNotificationSettings(true)}>I have enabled them — recheck <ChevronRight size={15} /></button></>}
            {(state === "denied" || iosInstall) && <button type="button" className="zynth-push-guide-button zynth-push-guide-wide" onClick={() => setShowGuide(true)}>See how to enable notifications <ChevronRight size={15} /></button>}
            <button type="button" className="zynth-push-later" onClick={() => setExpanded(false)}>Continue to ZYNTH for now</button>
            <small>Your reminder stays on the dashboard until this device is verified.</small>
          </section>
        </div>
      )}

      {showGuide && (
        <div className="zynth-push-guide-backdrop" role="presentation" onClick={() => setShowGuide(false)}>
          <section className="zynth-push-guide" role="dialog" aria-modal="true" aria-labelledby="zynth-push-guide-title" onClick={event => event.stopPropagation()}>
            <button type="button" className="zynth-push-dialog-close" aria-label="Close instructions" onClick={() => setShowGuide(false)}><X size={18} /></button>
            <div className="zynth-push-guide-icon"><Smartphone size={22} /></div>
            <span className="zynth-push-eyebrow">DEVICE SETUP</span>
            <h2 id="zynth-push-guide-title">{androidBlocked ? "Allow notifications in Android Settings" : iosInstall ? "Add ZYNTH to your Home Screen" : "Allow notifications for ZYNTH"}</h2>
            {androidBlocked ? (
              <ol><li>Tap <strong>Open Android notification settings</strong>.</li><li>Turn on <strong>Allow notifications</strong> for ZYNTH.</li><li>Return to ZYNTH. It will recheck Android and your server subscription.</li></ol>
            ) : iosInstall ? (
              <ol><li>Open ZYNTH in Safari.</li><li>Tap the Share button.</li><li>Choose <strong>Add to Home Screen</strong>, then tap Add.</li><li>Open ZYNTH from the new Home Screen icon.</li><li>Return here and tap Enable notifications.</li></ol>
            ) : (
              <ol><li>Open your browser's site settings for ZYNTH.</li><li>Find <strong>Notifications</strong> and change it to Allow.</li><li>Return to ZYNTH and tap Enable notifications.</li><li>Keep this page open while ZYNTH verifies your device.</li></ol>
            )}
            {androidBlocked ? <button type="button" className="zynth-push-enable zynth-push-enable-wide" onClick={() => { setShowGuide(false); openAndroidNotificationSettings(); }}>Open Android notification settings <ChevronRight size={16} /></button> : <button type="button" className="zynth-push-enable zynth-push-enable-wide" onClick={() => { setShowGuide(false); if (hasPushSupport() && Notification.permission !== "denied") void activate(); else void inspect(); }}>
              I've updated my settings <ChevronRight size={16} />
            </button>}
            {androidBlocked && <button type="button" className="zynth-push-guide-button zynth-push-guide-wide" onClick={() => { setShowGuide(false); openAndroidNotificationSettings(true); }}>I have enabled them — recheck</button>}
            <small>ZYNTH cannot change browser or operating-system permission settings on your behalf.</small>
          </section>
        </div>
      )}
    </>
  );
}
