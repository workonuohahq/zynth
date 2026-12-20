import * as SecureStore from "expo-secure-store";

const PENDING_ZPA_KEY = "zynth.native.pending-zpa-code";
const PENDING_REFERRAL_KEY = "zynth.native.pending-referral-code";
const API_ORIGIN = process.env.EXPO_PUBLIC_API_ORIGIN || "https://zynth.devs.surf";

export async function storePendingAttribution(input: { zpaCode?: string; referralCode?: string }) {
  const zpaCode = String(input.zpaCode || "").trim().toUpperCase();
  const referralCode = String(input.referralCode || "").trim();
  if (zpaCode) {
    await SecureStore.setItemAsync(PENDING_ZPA_KEY, zpaCode);
    await SecureStore.deleteItemAsync(PENDING_REFERRAL_KEY);
  } else if (referralCode) {
    await SecureStore.deleteItemAsync(PENDING_ZPA_KEY);
    await SecureStore.setItemAsync(PENDING_REFERRAL_KEY, referralCode);
  }
}

export async function getPendingAttribution() {
  const [zpaCode, referralCode] = await Promise.all([
    SecureStore.getItemAsync(PENDING_ZPA_KEY),
    SecureStore.getItemAsync(PENDING_REFERRAL_KEY)
  ]);
  return { zpaCode: zpaCode || "", referralCode: zpaCode ? "" : referralCode || "" };
}

export async function applyPendingAttribution(accessToken: string, overrides: { zpaCode?: string; referralCode?: string } = {}) {
  const pending = await getPendingAttribution();
  const zpaCode = String(overrides.zpaCode || pending.zpaCode).trim().toUpperCase();
  const referralCode = zpaCode ? "" : String(overrides.referralCode || pending.referralCode).trim();
  if (!zpaCode && !referralCode) return;

  const response = await fetch(new URL(zpaCode ? "/api/zpa/claim" : "/api/referral", API_ORIGIN), {
    method: "POST",
    credentials: "omit",
    cache: "no-store",
    headers: { "content-type": "application/json", authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ code: zpaCode || referralCode })
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    if (response.status >= 400 && response.status < 500) {
      if (zpaCode) await SecureStore.deleteItemAsync(PENDING_ZPA_KEY);
      else await SecureStore.deleteItemAsync(PENDING_REFERRAL_KEY);
    }
    throw new Error(String(data.error || "Unable to apply the referral attribution."));
  }
  if (zpaCode) await SecureStore.deleteItemAsync(PENDING_ZPA_KEY);
  else await SecureStore.deleteItemAsync(PENDING_REFERRAL_KEY);
}
