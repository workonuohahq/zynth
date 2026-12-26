import type { SupabaseClient } from "@supabase/supabase-js";
import { Buffer } from "node:buffer";

export const PWA_TOKEN_HEADER = "x-zynth-pwa-token";

export async function hashPwaToken(token: string) {
  const bytes = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
}

export async function validatePwaCredential(supabase: SupabaseClient,userId: string,token: string|null|undefined) {
  if (!token) return false;
  const tokenHash = await hashPwaToken(token);
  const { data, error } = await supabase.from("zynth_pwa_devices").select("id").eq("user_id", userId).eq("token_hash", tokenHash).is("revoked_at", null).maybeSingle();
  return !error && Boolean(data?.id);
}
/**
 * Compatibility guard for the short rollout window before the session-v2
 * migration is applied. JWT iat is second-granularity, so allow a small
 * registration delay while rejecting clearly older tabs.
 */
export async function isStaleLoginSession(supabase: SupabaseClient, userId: string, accessToken: string | null | undefined) {
  if (!userId || !accessToken) return false;
  let issuedAt = 0;
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString("utf8"));
    issuedAt = Number(payload.iat || 0);
  } catch { return false; }
  if (!issuedAt) return false;

  const { data, error } = await supabase.rpc("zynth_security_center");
  if (error || !data || typeof data !== "object") return false;
  const sessions = Array.isArray((data as any).sessions) ? (data as any).sessions : [];
  const current = sessions.find((session: any) => session?.current === true && !session?.revoked_at);
  if (!current?.created_at) return false;
  const currentCreatedAt = Date.parse(current.created_at);
  if (!Number.isFinite(currentCreatedAt)) return false;
  return issuedAt * 1000 + 2000 < currentCreatedAt;
}
