import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./config";
import { createSupabaseBearerClient, getBearerToken } from "./request";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hashPwaToken } from "@/lib/pwa/server";

type ServerClientOptions = { skipSingleDeviceCheck?: boolean };

function getJwtSessionId(token: string | null | undefined): string | null {
  if (!token) return null;
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const payload = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return typeof payload.session_id === "string" ? payload.session_id : null;
  } catch { return null; }
}

export async function createSupabaseServerClient(options: ServerClientOptions = {}) {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) throw new Error("Supabase public client configuration is missing.");

  const requestHeaders = await headers();
  const accessToken = getBearerToken(requestHeaders);
  const pwaToken = requestHeaders.get("x-zynth-pwa-token");
  let client: SupabaseClient;
  if (accessToken) {
    client = createSupabaseBearerClient(accessToken);
  } else {
    const cookieStore = await cookies();
    client = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(cookiesToSet) { try { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); } catch {} }
      }
    });
  }

  if (!options.skipSingleDeviceCheck) {
    const verifiedGetUser = client.auth.getUser.bind(client.auth);
    client.auth.getUser = (async (jwt?: string) => {
      let sessionToken = jwt || accessToken || null;
      if (!sessionToken) {
        const { data } = await client.auth.getSession();
        sessionToken = data.session?.access_token || null;
      }
      const result = await verifiedGetUser(sessionToken || undefined);
      if (!result.data.user) return result;

      const authSessionId = getJwtSessionId(sessionToken);
      if (!authSessionId) {
        return { ...result, data: { ...result.data, user: null }, error: { message: "SESSION_REPLACED" } as unknown as typeof result.error } as typeof result;
      }

      const { data: active, error } = await client.rpc("zynth_security_validate_auth_session", {
        p_auth_session_id: authSessionId,
        p_session_key: pwaToken
      });

      // A database/control-plane failure is not proof that the user's session was
      // replaced. Keep the request fail-closed, but expose a retryable service error
      // so clients do not destroy a valid local sign-in during a transient outage.
      if (error) {
        return { ...result, data: { ...result.data, user: null }, error: { message: "SECURITY_VALIDATION_UNAVAILABLE", status: 503 } as unknown as typeof result.error } as typeof result;
      }
      if (active !== true) {
        return { ...result, data: { ...result.data, user: null }, error: { message: "SESSION_REPLACED" } as unknown as typeof result.error } as typeof result;
      }
      return result;
      }
      if (error || active !== true) {
        return { ...result, data: { ...result.data, user: null }, error: { message: "SESSION_REPLACED" } as unknown as typeof result.error } as typeof result;
      }
      return result;
    }) as typeof client.auth.getUser;
  }

  return client;
}
