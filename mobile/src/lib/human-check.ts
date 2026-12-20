import { getNativeClientId } from "./native-device";

const API_ORIGIN = process.env.EXPO_PUBLIC_API_ORIGIN || "https://zynth.devs.surf";

export type HumanCheckOption = { id: string; label: string; glyph: string };
export type HumanCheckChallenge = {
  enabled: boolean;
  id: string;
  type: string;
  prompt: string;
  sequence: HumanCheckOption[];
  options: HumanCheckOption[];
  expiresIn: number;
};

export async function loadHumanCheck(mode: "visual" | "text" = "visual"): Promise<HumanCheckChallenge | null> {
  const clientId = await getNativeClientId();
  const response = await fetch(new URL(`/api/human-check/challenge?mode=${mode}`, API_ORIGIN), {
    headers: { "x-zynth-client-id": clientId },
    credentials: "omit",
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(data.error || "Human verification is unavailable."));
  return data.enabled === false ? null : data as HumanCheckChallenge;
}

export async function verifyHumanCheck(challengeId: string, answer: string): Promise<void> {
  const clientId = await getNativeClientId();
  const response = await fetch(new URL("/api/human-check/verify", API_ORIGIN), {
    method: "POST",
    headers: { "content-type": "application/json", "x-zynth-client-id": clientId },
    body: JSON.stringify({ challengeId, answer }),
    credentials: "omit",
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok !== true) throw new Error(String(data.error || "Complete the human verification challenge."));
}
