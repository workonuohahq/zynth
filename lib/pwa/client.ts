const STORAGE_KEY = "zynth-pwa-credential";
const TOKEN_HEADER = "x-zynth-pwa-token";
const TWA_SESSION_KEY = "zynth-twa-session";
const TWA_BUILD_KEY = "zynth-android-build";
const TWA_REFERRER = "android-app://surf.devs.zynth";

let memoryCredential: string | null = null;
let loadPromise: Promise<string | null> | null = null;

function hasStorage() {
  return typeof window !== "undefined" && "localStorage" in window;
}

function isZynthTwaLaunch() {
  if (typeof window === "undefined") return false;
  const referrer = document.referrer;
  if (referrer === TWA_REFERRER || referrer.startsWith(TWA_REFERRER + "/")) {
    try {
      window.sessionStorage.setItem(TWA_SESSION_KEY, "1");
    } catch {
      // The initial TWA referrer remains a valid signal for this page load.
    }
    return true;
  }
  try {
    return window.sessionStorage.getItem(TWA_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function isZynthTwaSession() { return isZynthTwaLaunch(); }

export function getZynthAndroidBuild() {
  if (typeof window === "undefined" || !isZynthTwaLaunch()) return null;
  try { return window.sessionStorage.getItem(TWA_BUILD_KEY); } catch { return null; }
}

export function isPwaStandalone() {
  if (typeof window === "undefined") return false;
  const standaloneMedia = window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standaloneMedia || iosStandalone || isZynthTwaLaunch();
}

export function getPwaCredential(): string | null {
  return memoryCredential;
}

export async function loadPwaCredential(): Promise<string | null> {
  if (memoryCredential) return memoryCredential;
  if (loadPromise) return loadPromise;
  loadPromise = Promise.resolve().then(() => {
    if (!hasStorage()) return null;
    try {
      const token = window.localStorage.getItem(STORAGE_KEY);
      memoryCredential = token;
      return token;
    } catch {
      return null;
    }
  }).finally(() => { loadPromise = null; });
  return loadPromise;
}

export async function setPwaCredential(token: string) {
  memoryCredential = token;
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, token);
  } catch {
    // The in-memory credential still protects the current app session.
  }
}

export async function clearPwaCredential() {
  memoryCredential = null;
  if (!hasStorage()) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing else is required for sign-out.
  }
}

export async function pwaFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const token = await loadPwaCredential();
  const headers = new Headers(init.headers || {});
  if (token) headers.set(TOKEN_HEADER, token);
  const androidBuild = getZynthAndroidBuild();
  if (androidBuild !== null) {
    headers.set("x-zynth-app-platform", "android");
    headers.set("x-zynth-android-build", androidBuild);
  }
  return fetch(input, { ...init, headers, credentials: "include" });
}
