import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./config";
import { getPwaCredential, loadPwaCredential } from "@/lib/pwa/client";

const nativeFetch: typeof fetch = typeof window !== "undefined"
  ? window.fetch.bind(window)
  : fetch;
let lastVerifiedAt = 0;
let verificationInFlight: Promise<boolean> | null = null;

async function guardedSupabaseFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (typeof window === "undefined") return nativeFetch(input, init);

  const url = typeof input === "string" ? new URL(input, window.location.href)
    : input instanceof URL ? input : new URL(input.url, window.location.href);
  if (!url.hostname.endsWith(".supabase.co")) return nativeFetch(input, init);

  const isLogout = url.pathname.startsWith("/auth/v1/logout");
  const grantType = url.pathname.startsWith("/auth/v1/token") ? url.searchParams.get("grant_type") : null;
  // Password sign-in and refresh must be allowed to establish/renew Auth tokens.
  if (isLogout || grantType === "password" || grantType === "refresh_token") {
    return nativeFetch(input, init);
  }

  await loadPwaCredential();
  const token = getPwaCredential();
  if (!token) return nativeFetch(input, init);

  if (Date.now() - lastVerifiedAt >= 4000) {
    if (!verificationInFlight) {
      verificationInFlight = (async () => {
        try {
          const check = await nativeFetch("/api/security/session", {
            method: "POST",
            headers: { "content-type": "application/json", "x-zynth-pwa-token": token },
            credentials: "include",
            cache: "no-store",
            body: JSON.stringify({ action: "heartbeat" })
          });
          const result = await check.json().catch(() => null);
          if (check.status === 401 || check.status === 409 || result?.active === false) {
            window.dispatchEvent(new Event("zynth:session-replaced"));
            return false;
          }
          if (!check.ok || result?.active !== true) return false;
          lastVerifiedAt = Date.now();
          return true;
        } catch { return false; }
      })().finally(() => { verificationInFlight = null; });
    }
    const verified = await verificationInFlight;
    if (!verified) {
      return new Response(JSON.stringify({ message: "This device session is no longer active or could not be verified." }), {
        status: 401, headers: { "content-type": "application/json", "cache-control": "no-store" }
      });
    }
  }

  return nativeFetch(input, init);
}

export function createSupabaseBrowserClient() {
  return createBrowserClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    global: { fetch: guardedSupabaseFetch }
  });
}
