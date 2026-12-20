import Constants from "expo-constants";
import { supabase } from "./supabase";
import {
  clearNativeDeviceToken,
  clearNativeSecurityDeviceId,
  getNativeSecurityDeviceId,
  getNativeClientId,
  getNativeDeviceToken,
  getNativePlatform,
  setNativeDeviceToken,
  setNativeSecurityDeviceId
} from "./native-device";

const API_ORIGIN = process.env.EXPO_PUBLIC_API_ORIGIN || Constants.expoConfig?.extra?.apiOrigin || "https://zynth.devs.surf";

export class ZynthApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ZynthApiError";
    this.status = status;
    this.code = code;
  }
}

async function currentAccessToken() {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw new ZynthApiError("Your ZYNTH session has expired. Sign in again.", 401, "AUTH_REQUIRED");
  return data.session.access_token;
}

export async function zynthApi<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const [accessToken, clientId, deviceToken] = await Promise.all([
    currentAccessToken(),
    getNativeClientId(),
    getNativeDeviceToken()
  ]);
  const headers = new Headers(init.headers || {});
  headers.set("authorization", `Bearer ${accessToken}`);
  headers.set("x-zynth-client-id", clientId);
  if (deviceToken) headers.set("x-zynth-pwa-token", deviceToken);
  if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const response = await fetch(new URL(path, API_ORIGIN), {
    ...init,
    headers,
    credentials: "omit",
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ZynthApiError(
      String(data.error || data.message || "ZYNTH could not complete this request."),
      response.status,
      typeof data.code === "string" ? data.code : undefined
    );
  }
  return data as T;
}

export async function activateNativeDevice(): Promise<void> {
  const [accessToken, clientId] = await Promise.all([currentAccessToken(), getNativeClientId()]);
  const response = await fetch(new URL("/api/pwa/activate", API_ORIGIN), {
    method: "POST",
    credentials: "omit",
    cache: "no-store",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "x-zynth-client-id": clientId,
      "x-zynth-native-platform": getNativePlatform()
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.token !== "string" || typeof data.deviceId !== "string") {
    throw new ZynthApiError(String(data.error || "Unable to activate this device securely."), response.status || 503);
  }
  await setNativeDeviceToken(data.token);
  await setNativeSecurityDeviceId(data.deviceId);
}

export async function ensureNativeDevice(): Promise<void> {
  const token = await getNativeDeviceToken();
  if (token) {
    try {
      await zynthApi("/api/pwa/validate");
      return;
    } catch (reason) {
      if (!(reason instanceof ZynthApiError) || reason.code !== "PWA_REQUIRED") throw reason;
      await clearNativeDeviceToken();
      await clearNativeSecurityDeviceId();
    }
  }
  await activateNativeDevice();
}

export async function deactivateNativeDevice(): Promise<void> {
  const deviceId = await getNativeSecurityDeviceId();
  const token = await getNativeDeviceToken();
  if (!deviceId || !token) throw new ZynthApiError("This device is not registered for secure revocation. Sign out and review active devices from the web workspace.", 409);

  // Revoke the shared security-registry device while the per-install API
  // credential is still valid; the proxy requires that credential here.
  await zynthApi("/api/security/session", {
    method: "POST",
    body: JSON.stringify({ action: "revoke_device", deviceId })
  });

  // Then revoke the credential that actually gates protected API requests.
  const accessToken = await currentAccessToken();
  const clientId = await getNativeClientId();
  const response = await fetch(new URL("/api/pwa/revoke", API_ORIGIN), {
    method: "POST",
    credentials: "omit",
    cache: "no-store",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "x-zynth-client-id": clientId,
      "x-zynth-pwa-token": token
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ZynthApiError(String(data.error || "Unable to revoke this device credential."), response.status || 503);
  await clearNativeDeviceToken();
  await clearNativeSecurityDeviceId();
}
