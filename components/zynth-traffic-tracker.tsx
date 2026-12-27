"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import styles from "./zynth-traffic-tracker.module.css";

const CONSENT_KEY = "zynth-analytics-consent";
const SESSION_KEY = "zynth-analytics-session";

function publicPath(path: string) {
  return !["/admin", "/dashboard", "/trader", "/api", "/auth", "/login", "/register", "/install", "/security"].some(
    (prefix) => path === prefix || path.startsWith(prefix + "/")
  );
}

export default function ZynthTrafficTracker() {
  const pathname = usePathname();
  const [consent, setConsent] = useState<"yes" | "no" | "pending">("pending");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(CONSENT_KEY);
      setConsent(saved === "yes" || saved === "no" ? saved : "pending");
    } catch {
      setConsent("no");
    }
  }, []);

  useEffect(() => {
    if (consent !== "yes" || !pathname || !publicPath(pathname)) return;
    let visitorId = "";
    try {
      visitorId = sessionStorage.getItem(SESSION_KEY) || "";
      if (!visitorId) {
        visitorId = crypto.randomUUID();
        sessionStorage.setItem(SESSION_KEY, visitorId);
      }
    } catch { return; }

    const params = new URLSearchParams(window.location.search);
    void fetch("/api/traffic/collect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        visitorId,
        pagePath: pathname,
        referrer: document.referrer,
        utmSource: params.get("utm_source") || "",
        utmMedium: params.get("utm_medium") || ""
      }),
      keepalive: true
    }).catch(() => {});
  }, [consent, pathname]);

  function choose(value: "yes" | "no") {
    try { localStorage.setItem(CONSENT_KEY, value); } catch {}
    setConsent(value);
  }

  if (!pathname || !publicPath(pathname)) return null;
  if (consent !== "pending") return <button type="button" className={styles.privacy} onClick={() => setConsent("pending")}>Privacy choices</button>;
  return (
    <aside className={styles.consent} aria-label="Analytics preference">
      <div>
        <strong>Help improve ZYNTH</strong>
        <p>Allow anonymous, first-party page analytics to help us understand which public pages are useful. No names, email addresses or IP addresses are stored.</p>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.accept} onClick={() => choose("yes")}>Allow analytics</button>
        <button type="button" className={styles.decline} onClick={() => choose("no")}>Decline</button>
      </div>
    </aside>
  );
}
