"use client";

import { useEffect } from "react";
import { getPwaCredential, loadPwaCredential } from "@/lib/pwa/client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function PwaFetchBridge() {
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setInterval> | null = null;
    let loggingOut = false;
    const originalFetch = window.fetch.bind(window);

    const forceLogout = async () => {
      if (loggingOut) return;
      loggingOut = true;
      try { await createSupabaseBrowserClient().auth.signOut({ scope: "local" }); } catch {}
      window.location.replace("/login?reason=session_replaced");
    };

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? new URL(input, window.location.href)
        : input instanceof URL ? input : new URL(input.url, window.location.href);

      if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/")) {
        return originalFetch(input, init);
      }

      await loadPwaCredential();
      if (!active) return originalFetch(input, init);

      const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
      const token = getPwaCredential();
      if (token) headers.set("x-zynth-pwa-token", token);
      try {
        const build = window.sessionStorage.getItem("zynth-android-build");
        if (build !== null) {
          headers.set("x-zynth-app-platform", "android");
          headers.set("x-zynth-android-build", build);
        }
      } catch {}

      const response = await originalFetch(input, { ...(init || {}), headers });
      if (response.status === 401 && !url.pathname.startsWith("/api/auth/") && !url.pathname.startsWith("/api/pwa/")) {
        void forceLogout();
      }
      if (response.status === 426) {
        try {
          const build = window.sessionStorage.getItem("zynth-android-build") || "0";
          window.location.replace("/pwa-boot?source=twa&build=" + encodeURIComponent(build));
        } catch { window.location.replace("/pwa-boot?source=twa&build=0"); }
      }
      return response;
    };

    const heartbeat = async () => {
      if (!active || loggingOut || document.visibilityState !== "visible" || !getPwaCredential()) return;
      try {
        const response = await window.fetch("/api/security/session", {
          method: "POST",
          headers: { "content-type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ action: "heartbeat" })
        });
        const result = await response.json().catch(() => null);
        if (response.status === 401 || response.status === 409 || result?.active === false) await forceLogout();
      } catch {}
    };

    void loadPwaCredential().then(() => {
      if (!active) return;
      void heartbeat();
      timer = setInterval(() => { void heartbeat(); }, 12000);
    });
    const onVisibility = () => { if (document.visibilityState === "visible") void heartbeat(); };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.fetch = originalFetch;
    };
  }, []);

  return null;
}
