import type { NextRequest } from "next/server";

/**
 * The browser keeps this identifier in an HttpOnly cookie. Native clients keep
 * the same random identifier in platform secure storage and send it explicitly.
 * It scopes one-use human-check challenges; it is not an authentication token.
 */
export function getHumanCheckClientId(request: NextRequest): string {
  const headerId = request.headers.get("x-zynth-client-id")?.trim() || "";
  const cookieId = request.cookies.get("zynth_human_check_id")?.value || "";
  const candidate = /^[A-Za-z0-9_-]{16,80}$/.test(headerId) ? headerId : cookieId;
  return /^[A-Za-z0-9_-]{16,80}$/.test(candidate) ? candidate : crypto.randomUUID();
}
