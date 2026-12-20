import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./config";
import { createSupabaseBearerClient, getBearerToken } from "./request";

export async function createSupabaseServerClient() {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) throw new Error("Supabase public client configuration is missing.");

  // Native clients keep their Supabase session in the platform's secure store
  // and send its short-lived access token as Bearer. Browser/PWA sessions keep
  // using the existing SSR cookie flow unchanged.
  const requestHeaders = await headers();
  const accessToken = getBearerToken(requestHeaders);
  if (accessToken) return createSupabaseBearerClient(accessToken);

  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(cookiesToSet) { try { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); } catch {} }
    }
  });
}
