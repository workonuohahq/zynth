"use client";

import { useEffect } from "react";
import { clearPwaCredential, getPwaCredential, loadPwaCredential } from "@/lib/pwa/client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function PwaFetchBridge() {
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setInterval> | null = null;
    let loggingOut = false;
    let lastSessionCheck = 0;
    let sessionCheck: Promise<"active" | "replaced" | "unavailable"> | null = null;
    const originalFetch = window.fetch.bind(window);

    const forceLogout = async () => {
      if (loggingOut) return;
      loggingOut = true;
      await clearPwaCredential();
      try { await createSupabaseBrowserClient().auth.signOut({ scope: "local" }); } catch {}
      window.location.replace("/login?reason=session_replaced");
    };
    const onSessionReplaced = () => { void forceLogout(); };

    const verifySession = (token: string): Promise<"active" | "replaced" | "unavailable"> => {
      if (Date.now() - lastSessionCheck < 4000) return Promise.resolve("active");
      if (sessionCheck) return sessionCheck as Promise<"active" | "replaced" | "unavailable">;
      sessionCheck = (async () => {
        try {
          const response = await originalFetch("/api/security/session", {
            method: "POST",
            headers: { "content-type": "application/json", "x-zynth-pwa-token": token },
            credentials: "include",
            cache: "no-store",
            body: JSON.stringify({ action: "heartbeat" })
          });
          const result = await response.json().catch(() => null);
          if (response.status === 401 || response.status === 409 || result?.active === false) return "replaced";
          if (!response.ok || result?.active !== true) return "unavailable";
          lastSessionCheck = Date.now();
          return "active";
        } catch { return "unavailable"; }
      })().finally(() => { sessionCheck = null; });
      return sessionCheck as Promise<"active" | "replaced" | "unavailable">;
    };

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? new URL(input, window.location.href)
        : input instanceof URL ? input : new URL(input.url, window.location.href);
      const isSameOriginApi = url.origin === window.location.origin && url.pathname.startsWith("/api/");
      if (!isSameOriginApi) return originalFetch(input, init);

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
      if (response.status === 409 && !url.pathname.startsWith("/api/pwa/")) {
        const payload = await response.clone().json().catch(() => null);
        if (payload?.code === "SESSION_REPLACED") void forceLogout();
      }
      if (response.status === 401 && !url.pathname.startsWith("/api/auth/") && !url.pathname.startsWith("/api/pwa/")) {
        const currentToken = getPwaCredential();
        if (currentToken) {
          lastSessionCheck = 0;
          void verifySession(currentToken).then(status => { if (status === "replaced") return forceLogout(); });
        }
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
      if (!active || loggingOut || document.visibilityState !== "visible") return;
      const token = getPwaCredential();
      if (!token) return;
      const status = await verifySession(token);
      if (status === "replaced") await forceLogout();
    };

    window.addEventListener("zynth:session-replaced", onSessionReplaced);
    void loadPwaCredential().then(() => {
      if (!active) return;
      void heartbeat();
      timer = setInterval(() => { void heartbeat(); }, 5000);
    });
    const onVisibility = () => { if (document.visibilityState === "visible") { lastSessionCheck = 0; void heartbeat(); } };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onVisibility);
    window.addEventListener("pageshow", onVisibility);

    return () => {
      active = false;
      if (timer) clearInterval(timer);
      window.removeEventListener("zynth:session-replaced", onSessionReplaced);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onVisibility);
      window.removeEventListener("pageshow", onVisibility);
      window.fetch = originalFetch;
    };
  }, []);

  return null;
}
