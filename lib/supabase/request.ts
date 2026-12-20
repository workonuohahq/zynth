import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./config";

/** Accept only an explicit Bearer credential. Cookies remain the web default. */
export function getBearerToken(requestHeaders: Headers): string | null {
  const authorization = requestHeaders.get("authorization")?.trim() || "";
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  return match?.[1] || null;
}

/**
 * Creates a request-scoped Supabase client for native clients.
 * The JWT is still verified by Supabase; the publishable key is never treated
 * as a user credential and no service-role key is used here.
 */
export function createSupabaseBearerClient(accessToken: string): SupabaseClient {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new Error("Supabase public client configuration is missing.");
  }
  if (!accessToken || /\s/.test(accessToken)) {
    throw new Error("A valid bearer access token is required.");
  }

  const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false
    },
    global: {
      headers: { Authorization: `Bearer ${accessToken}` }
    }
  });

  // Existing server routes call auth.getUser() without an argument. Bind that
  // call to the verified request token so route authorization stays centralized.
  const getUser = client.auth.getUser.bind(client.auth);
  client.auth.getUser = ((jwt?: string) => getUser(jwt || accessToken)) as typeof client.auth.getUser;
  return client;
}
