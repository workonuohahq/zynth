"use client";

import { useEffect, useState } from "react";
import { isPwaStandalone, loadPwaCredential, pwaFetch, clearPwaCredential } from "@/lib/pwa/client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function installUrl() {
  return "/install?next=" + encodeURIComponent(window.location.pathname + window.location.search);
}

export default function PwaWorkspaceGate({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    async function verify() {
      if (!isPwaStandalone()) { window.location.replace(installUrl()); return; }
      const token = await loadPwaCredential();
      if (!token) { window.location.replace("/pwa-boot?next=" + encodeURIComponent(window.location.pathname + window.location.search)); return; }

      try {
        const response = await pwaFetch("/api/pwa/validate", { cache: "no-store" });
        if (response.status === 401 || response.status === 409) {
          try { await createSupabaseBrowserClient().auth.signOut({ scope: "local" }); } catch {}
          window.location.replace("/login?reason=session_replaced");
          return;
        }
        if (response.status === 403) {
          await clearPwaCredential();
          window.location.replace("/pwa-boot?next=" + encodeURIComponent(window.location.pathname + window.location.search));
          return;
        }
        if (!response.ok) {
          window.location.replace("/pwa-boot?next=" + encodeURIComponent(window.location.pathname + window.location.search));
          return;
        }
        if (!cancelled) setReady(true);
      } catch {
        if (!cancelled) window.location.replace("/pwa-boot?next=" + encodeURIComponent(window.location.pathname + window.location.search));
      }
    }
    void verify();
    return () => { cancelled = true; };
  }, []);

  if (!ready) return <div className="pwa-workspace-loading" aria-live="polite"><span />Securing your ZYNTH workspace…</div>;
  return <>{children}</>;
}
