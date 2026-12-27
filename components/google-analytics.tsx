"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ShieldCheck, CheckCircle2, X, SlidersHorizontal } from "lucide-react";
import "./google-analytics.css";

type ConsentChoice = "granted" | "denied" | "unknown";

declare global {
  interface Window {
    dataLayer?: IArguments[];
    gtag?: (...args: any[]) => void;
  }
}

const CONSENT_KEY = "zynth-analytics-consent-v1";

function safePagePath(pathname: string) {
  const parts = pathname.split("/").map((part) => {
    if (!part) return "";
    let decoded = part;
    try { decoded = decodeURIComponent(part); } catch {}
    if (/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(decoded) || /^\d+$/.test(decoded) || decoded.includes("@")) return ":id";
    if (decoded.length > 64) return ":page";
    return part;
  });
  return parts.join("/") || "/";
}

function clearAnalyticsCookies() {
  document.cookie.split(";").forEach((part) => {
    const name = part.split("=")[0]?.trim();
    if (name && (name === "_ga" || name.startsWith("_ga_") || name === "_gid")) {
      document.cookie = name + "=; Max-Age=0; path=/; SameSite=Lax; Secure";
      document.cookie = name + "=; Max-Age=0; path=/; domain=.devs.surf; SameSite=Lax; Secure";
    }
  });
}

function updateConsent(granted: boolean) {
  if (!window.gtag) return;
  window.gtag("consent", "update", {
    analytics_storage: granted ? "granted" : "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    functionality_storage: "granted",
    security_storage: "granted",
  });
}

export default function GoogleAnalytics() {
  const pathname = usePathname();
  const previousPage = useRef<string | null>(null);
  const [measurementId, setMeasurementId] = useState("");
  const [consent, setConsent] = useState<ConsentChoice>("unknown");
  const [showChoices, setShowChoices] = useState(false);
  const [scriptReady, setScriptReady] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CONSENT_KEY);
      if (saved === "granted" || saved === "denied") {
        setConsent(saved);
      }
    } catch {}

    let active = true;
    fetch("/api/analytics/config", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((result) => {
        if (active && typeof result?.measurementId === "string") {
          setMeasurementId(result.measurementId);
        }
      })
      .catch(() => {});
    const configUpdated = (event: Event) => {
      const nextId = (event as CustomEvent<{ measurementId?: string }>).detail?.measurementId;
      if (typeof nextId === "string") setMeasurementId(nextId);
    };
    window.addEventListener("zynth-analytics-config-updated", configUpdated);
    const openPrivacySettings = () => setShowChoices(true);
    window.addEventListener("zynth-open-privacy-settings", openPrivacySettings);
    return () => { active = false; window.removeEventListener("zynth-analytics-config-updated", configUpdated); window.removeEventListener("zynth-open-privacy-settings", openPrivacySettings); };
  }, []);

  useEffect(() => {
    if (measurementId && consent === "unknown") setShowChoices(true);
  }, [measurementId, consent]);

  useEffect(() => {
    if (!measurementId || consent !== "granted") {
      if (window.gtag) updateConsent(false);
      if (consent === "denied" || !measurementId) clearAnalyticsCookies();
      setScriptReady(false);
      return;
    }

    window.dataLayer = window.dataLayer || [];
    if (!window.gtag) {
      window.gtag = function () {
        window.dataLayer!.push(arguments);
      };
    }

    window.gtag("consent", "default", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      functionality_storage: "granted",
      security_storage: "granted",
    });
    updateConsent(true);

    const existing = document.getElementById("zynth-ga4-script") as HTMLScriptElement | null;
    if (existing) {
      window.gtag("js", new Date());
      window.gtag("config", measurementId, {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
      });
      setScriptReady(true);
      return;
    }

    const script = document.createElement("script");
    script.id = "zynth-ga4-script";
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(measurementId);
    script.onload = () => setScriptReady(true);
    script.onerror = () => setScriptReady(false);
    document.head.appendChild(script);

    window.gtag("js", new Date());
    window.gtag("config", measurementId, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
  }, [measurementId, consent]);

  useEffect(() => {
    if (consent !== "granted" || !measurementId || !scriptReady || !window.gtag) return;
    const pagePath = safePagePath(pathname || "/");
    if (pagePath === "/admin" || pagePath.startsWith("/admin/")) return;
    const pageLocation = window.location.origin + pagePath;
    let pageReferrer = previousPage.current;
    if (!pageReferrer && document.referrer) {
      try { pageReferrer = new URL(document.referrer).origin; } catch { pageReferrer = null; }
    }
    window.gtag("event", "page_view", {
      send_to: measurementId,
      page_path: pagePath,
      page_location: pageLocation,
      page_title: "ZYNTH",
      ...(pageReferrer ? { page_referrer: pageReferrer } : {}),
    });
    previousPage.current = pageLocation;
  }, [pathname, consent, measurementId, scriptReady]);

  function chooseConsent(choice: "granted" | "denied") {
    try { window.localStorage.setItem(CONSENT_KEY, choice); } catch {}
    setConsent(choice);
    setShowChoices(false);
    if (choice === "denied") updateConsent(false);
  }

  return (
    <>
      {showChoices && (
        <section className="zynth-analytics-consent" role="dialog" aria-modal="false" aria-label="Analytics privacy choices">
          <div className="zynth-analytics-consent-icon"><ShieldCheck size={19}/></div>
          <div className="zynth-analytics-consent-copy">
            <strong>Help us improve ZYNTH</strong>
            <p>Allow Google Analytics to measure visits and understand which pages are useful. Analytics stays off unless you choose to accept. We do not send account details, form contents or transaction information.</p>
            <a href="/privacy">Privacy information</a>
          </div>
          <div className="zynth-analytics-consent-actions">
            <button type="button" className="zynth-analytics-accept" onClick={() => chooseConsent("granted")}><CheckCircle2 size={14}/> Accept analytics</button>
            <button type="button" className="zynth-analytics-reject" onClick={() => chooseConsent("denied")}>Decline analytics</button>
          </div>
          <button type="button" className="zynth-analytics-close" aria-label="Close privacy choices" onClick={() => setShowChoices(false)}><X size={16}/></button>
        </section>
      )}
      {measurementId && consent === "unknown" && !showChoices && (
        <button type="button" className="zynth-analytics-privacy" onClick={() => setShowChoices(true)} aria-label="Open privacy choices">
          <SlidersHorizontal size={14}/> Privacy choices
        </button>
      )}
    </>
  );
}
