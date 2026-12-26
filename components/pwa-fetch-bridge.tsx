"use client";

import { useEffect } from "react";
import { getPwaCredential, loadPwaCredential } from "@/lib/pwa/client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function PwaFetchBridge() {
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setInterval> | null = null;
    let loggingOut = false;
    let lastSessionCheck = 0;
    let sessionCheck: Promise<boolean> | null = null;
    const originalFetch = window.fetch.bind(window);

    const forceLogout = async () => {
      if (loggingOut) return;
      loggingOut = true;
      try { await createSupabaseBrowserClient().auth.signOut({ scope: "local" }); } catch {}
      window.location.replace("/login?reason=session_replaced");
    };

    const verifySession = (token: string) => {
      if (Date.now() - lastSessionCheck < 4000) return Promise.resolve(true);
      if (sessionCheck) return sessionCheck;
      sessionCheck = (async () => {
        try {
          const response = await originalFetch("/api/security/session", {
            method: "POST",
            headers: { "content-type": "application/json", "x-zynth-pwa-token": token },
            cache: "no-store",
            body: JSON.stringify({ action: "heartbeat" })
          });
          const result = await response.json().catch(() => null);
          if (!response.ok || result?.active !== true) {
            await forceLogout();
            return false;
          }
          lastSessionCheck = Date.now();
          return true;
        } catch { return false; }
      })().finally(() => { sessionCheck = null; });
      return sessionCheck;
    };

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? new URL(input, window.location.href)
        : input instanceof URL ? input : new URL(input.url, window.location.href);
      const isSameOriginApi = url.origin === window.location.origin && url.pathname.startsWith("/api/");
      const isSupabaseApi = url.hostname.endsWith(".supabase.co")
        && !url.pathname.startsWith("/auth/v1/logout");

      if (!isSameOriginApi && !isSupabaseApi) return originalFetch(input, init);

      await loadPwaCredential();
      if (!active) return originalFetch(input, init);
      const token = getPwaCredential();
      if (isSupabaseApi) {
        if (token && !(await verifySession(token))) {
          await forceLogout();
          return new Response(JSON.stringify({ message: "This device session is no longer active." }), {
            status: 401, headers: { "content-type": "application/json", "cache-control": "no-store" }
          });
        }
        return originalFetch(input, init);
      }

      const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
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
      if (!active || loggingOut || document.visibilityState !== "visible") return;
      const token = getPwaCredential();
      if (!token) return;
      const ok = await verifySession(token);
      if (!ok) await forceLogout();
    };

    void loadPwaCredential().then(() => {
      if (!active) return;
      void heartbeat();
      timer = setInterval(() => { void heartbeat(); }, 12000);
    });
    const onVisibility = () => { if (document.visibilityState === "visible") { lastSessionCheck = 0; void heartbeat(); } };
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
