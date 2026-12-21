"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDownToLine, ArrowRight, CheckCircle2, CircleHelp, Download, Laptop, LockKeyhole, MonitorDown, Share, ShieldCheck, Smartphone, Sparkles, Zap } from "lucide-react";
import { detectDeviceInfo, type DeviceInfo } from "@/lib/pwa/device";

declare global {
  interface WindowEventMap { beforeinstallprompt: BeforeInstallPromptEvent; }
  interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  }
}

type AndroidRelease = { available: boolean; installationPaused?: boolean; release: { version: string; versionCode?: number; fileName: string; fileSize: number } | null };

function getDeviceInfo(): DeviceInfo {
  const detected = detectDeviceInfo(navigator.userAgent || "", navigator.platform || "", navigator.maxTouchPoints || 0);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true || document.referrer.startsWith("android-app://");
  return { ...detected, standalone };
}

function getNextPath() {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "";
  return value >= 1024 * 1024 ? `${(value / (1024 * 1024)).toFixed(1)} MB` : `${Math.ceil(value / 1024)} KB`;
}

export default function InstallPage() {
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [release, setRelease] = useState<AndroidRelease | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [checking, setChecking] = useState(true);
  const [installing, setInstalling] = useState(false);
  const [downloadStarted, setDownloadStarted] = useState(false);
  const [nextPath, setNextPath] = useState("/dashboard");
  const [updateMode, setUpdateMode] = useState(false);

  useEffect(() => {
    setNextPath(getNextPath());
    setUpdateMode(new URLSearchParams(window.location.search).get("update") === "1");
    const info = getDeviceInfo();
    setDevice(info);
    setInstalled(info.standalone);
    const onPrompt = (event: BeforeInstallPromptEvent) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const onInstalled = () => { setInstalled(true); setInstalling(false); setInstallPrompt(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if (info.family === "android") {
      fetch("/api/pwa/android", { cache: "no-store" }).then(async (response) => {
        if (response.ok) setRelease(await response.json());
      }).catch(() => undefined).finally(() => setChecking(false));
    } else {
      setChecking(false);
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const destinationLabel = useMemo(() => nextPath.startsWith("/trader") ? "Trader Desk" : "Investor Dashboard", [nextPath]);
  const isIos = device?.family === "ios";
  const isAndroid = device?.family === "android";
  const isMac = device?.family === "mac";
  const isDesktop = device && ["mac", "windows", "chromeos", "linux"].includes(device.family);

  async function installWebApp() {
    if (!installPrompt) return;
    setInstalling(true);
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
      setInstallPrompt(null);
      setInstalling(false);
    } catch {
      setInstalling(false);
    }
  }

  const iosInstructions = device?.browser === "Safari"
    ? ["Tap Safari's Share icon (the square with an upward arrow).", "Scroll the iPhone share sheet and tap Add to Home Screen.", "Tap Add. Open ZYNTH from the new home-screen icon."]
    : [
      device?.browser === "Chrome" ? "In Chrome, tap Share (or open ⋮ and choose Share)." : device?.browser === "Edge" ? "In Edge, open … and choose Share." : device?.browser === "Firefox" ? "In Firefox, tap the Share icon." : device?.browser === "Opera" ? "In Opera, open the menu and choose Share." : `In ${device?.browser || "your browser"}, open the menu and choose Share.`,
      "In the iPhone share sheet, scroll and choose Add to Home Screen, then tap Add.",
      "If Add to Home Screen is not offered, choose Open in Safari and repeat the steps."
    ];
  const desktopInstructions = isMac && device?.browser === "Safari"
    ? ["In Safari, open the File menu and choose Add to Dock (macOS Sonoma 14 or later).", "Confirm the name and click Add.", "Launch ZYNTH from your Dock. If Add to Dock is unavailable, open ZYNTH in Chrome and use its Install option."]
    : device?.browser === "Chrome"
      ? ["Open the browser menu (⋮).", "Choose Install ZYNTH or Install page as app.", "Confirm Install and launch ZYNTH from your apps."]
      : device?.browser === "Edge"
        ? ["Open the browser menu (…)." , "Choose Apps, then Install this site as an app.", "Confirm Install."]
        : device?.browser === "Brave"
          ? ["Open the Brave menu (⋮).", "Choose Save and share or More tools, then Install page as app if offered.", "Confirm Install and launch ZYNTH from Brave's apps."]
          : device?.browser === "Opera"
            ? ["Open the Opera menu.", "Choose Install ZYNTH or Install page as app if offered.", "Confirm installation."]
            : ["Open this page in Chrome or Edge for the full app-install option.", "Use the browser menu and choose Install app or Install this site as an app.", "If installation is unavailable, bookmark ZYNTH for quick access."];

  return (
    <main className="pwa-gate">
      <div className="pwa-gate-glow" aria-hidden="true"/>
      <section className="pwa-gate-card pwa-install-premium pwa-device-install" aria-labelledby="pwa-install-title">
        <div className="pwa-premium-topline">
          <div className="pwa-brand"><span className="pwa-brand-mark">Z</span><span>ZYNTH</span></div>
          <span className="pwa-secure-status"><span className="pwa-status-dot"/> DEVICE INSTALL CENTER</span>
        </div>
        <div className="pwa-hero-mark"><div className="pwa-hero-ring pwa-ring-one"/><div className="pwa-hero-ring pwa-ring-two"/><div className="pwa-hero-icon">{isDesktop ? <Laptop size={30} strokeWidth={1.5}/> : <Smartphone size={30} strokeWidth={1.5}/>}</div></div>
        <span className="pwa-eyebrow"><ShieldCheck size={13}/> SECURE WORKSPACE</span>
        <h1 id="pwa-install-title">ZYNTH belongs<br/>on your device.</h1>
        <p className="pwa-copy">The official ZYNTH app experience, powered by the same secure web platform used on every device. We have identified your device and selected the right installation route.</p>

        <div className="pwa-device-summary">
          <span><span className="pwa-device-summary-dot"/> DEVICE DETECTED</span>
          <b>{device?.family === "ios" ? "iPhone / iPad" : device?.family === "android" ? "Android device" : device?.family === "mac" ? "Mac" : device?.family === "windows" ? "Windows PC" : device?.family === "chromeos" ? "Chromebook" : device?.family === "linux" ? "Linux computer" : "Your device"} · {device?.browser || "Checking browser"}</b>
        </div>

        <div className="pwa-benefits pwa-benefits-premium">
          <div><span className="pwa-benefit-icon"><LockKeyhole size={15}/></span><span><b>Private workspace</b><small>Protected access to your ZYNTH environment</small></span><CheckCircle2 size={15}/></div>
          <div><span className="pwa-benefit-icon"><Zap size={15}/></span><span><b>Direct access</b><small>Launch ZYNTH from your home screen or apps</small></span><CheckCircle2 size={15}/></div>
          <div><span className="pwa-benefit-icon"><Sparkles size={15}/></span><span><b>Device-aware setup</b><small>Clear instructions for your browser and device</small></span><CheckCircle2 size={15}/></div>
        </div>

        {checking ? <div className="pwa-checking" aria-live="polite"><span/>Checking the available ZYNTH app release…</div>
          : isAndroid && release?.installationPaused && !updateMode ? <div className="pwa-ios-guide pwa-manual-guide"><div className="pwa-guide-icon"><LockKeyhole size={17}/></div><div><b>New Android installations are temporarily paused</b><p>ZYNTH is carrying out an app distribution update. Please check again later. Existing users who need a mandatory update can use their in-app update prompt.</p></div></div>
          : isAndroid && release?.available ? <div className="pwa-install-actions">
              {updateMode ? <div className="pwa-ios-guide pwa-manual-guide"><div className="pwa-guide-icon"><ShieldCheck size={17}/></div><div><b>Required ZYNTH update</b><p>Your installed app needs the latest version before you can continue. Download and install this official update, then reopen ZYNTH.</p></div></div> : null}
              <a className="pwa-install-btn pwa-install-premium-btn" href={updateMode ? "/api/pwa/android?download=1&update=1" : "/api/pwa/android?download=1"} onClick={() => setDownloadStarted(true)}><span className="pwa-install-btn-label">{updateMode ? "Download required update" : "Download Android app"} · v{release.release?.version}</span><ArrowDownToLine size={17}/></a>
              <div className="pwa-ios-guide pwa-manual-guide"><div className="pwa-guide-icon"><Download size={17}/></div><div><b>{downloadStarted ? "Your APK download has started" : "After the download"}</b><p>Open the downloaded APK from your notification or Downloads folder. If Android asks, allow your browser or file manager to install unknown apps, then return to the APK and tap Install. Android requires you to approve this step; a website cannot install an APK silently.</p><small>{formatBytes(release.release?.fileSize || 0)} · Official ZYNTH web-powered Android app · Same live platform</small></div></div>
            </div>
          : installed ? <div className="pwa-ios-guide pwa-success-guide"><div className="pwa-guide-icon"><CheckCircle2 size={17}/></div><div><b>ZYNTH is installed</b><p>Open ZYNTH from your home screen, Dock or app launcher to continue.</p></div></div>
          : isAndroid && installPrompt ? <button className="pwa-install-btn pwa-install-premium-btn" onClick={installWebApp} disabled={installing}><span className="pwa-install-btn-label">{installing ? "Opening installation…" : "Install ZYNTH App"}</span><ArrowRight size={16}/></button>
          : isAndroid ? <div className="pwa-ios-guide pwa-manual-guide"><div className="pwa-guide-icon"><Smartphone size={17}/></div><div><b>Install ZYNTH from your browser</b><ol><li>Open the browser menu (⋮ or …).</li><li>Choose Install app or Add to Home Screen if offered.</li><li>If no install option appears, open ZYNTH in Chrome and try again.</li></ol><p className="pwa-browser-note">The official Android APK has not been published yet. The web app remains available while the release is prepared.</p></div></div>
          : isIos ? <div className="pwa-ios-guide pwa-manual-guide"><div className="pwa-guide-icon"><Share size={17}/></div><div><b>Add ZYNTH to your Home Screen</b><ol>{iosInstructions.map((step) => <li key={step}>{step}</li>)}</ol><p className="pwa-browser-note">{device?.browser === "Safari" ? "Safari is the recommended iPhone installation route." : `For ${device?.browser}, use its Share option. If Add to Home Screen is not shown, open this page in Safari.`}</p></div></div>
          : isDesktop && installPrompt ? <button className="pwa-install-btn pwa-install-premium-btn" onClick={installWebApp} disabled={installing}><span className="pwa-install-btn-label">{installing ? "Opening installation…" : "Install ZYNTH App"}</span><ArrowRight size={16}/></button>
          : isDesktop ? <div className="pwa-ios-guide pwa-manual-guide"><div className="pwa-guide-icon"><MonitorDown size={17}/></div><div><b>Install ZYNTH on this computer</b><ol>{desktopInstructions.map((step) => <li key={step}>{step}</li>)}</ol></div></div>
          : <div className="pwa-ios-guide pwa-manual-guide"><div className="pwa-guide-icon"><CircleHelp size={17}/></div><div><b>Open ZYNTH in a supported browser</b><p>Use a modern browser with app installation support, or continue using ZYNTH directly on the website.</p></div></div>}

        <div className="pwa-trust-footer"><span><ShieldCheck size={12}/> ZYNTH secure access</span><span>•</span><span>Device-specific instructions</span></div>
        <small className="pwa-footnote">Android APK installation requires your approval. iPhone and desktop installations use the browser's secure web-app features.</small>
      </section>
    </main>
  );
}
