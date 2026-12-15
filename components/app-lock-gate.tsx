"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Fingerprint, LockKeyhole, ShieldCheck } from "lucide-react";
import { clearPwaCredential, pwaFetch } from "@/lib/pwa/client";

type LockConfig = { version: 1; enabled: boolean; method: "pin" | "pattern"; salt: string; verifier: string; biometric?: boolean; credentialId?: string; publicKey?: string; publicKeyAlgorithm?: number };
const keyFor = (userId: string) => `zynth:app-lock:v1:${userId}`;
const decode = (v: string) => Uint8Array.from(atob(v), c => c.charCodeAt(0));
const encode = (v: Uint8Array) => btoa(Array.from(v, byte => String.fromCharCode(byte)).join(""));
async function digest(value: string, salt: string) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(value), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: decode(salt), iterations: 310000, hash: "SHA-256" }, material, 256);
  return encode(new Uint8Array(bits));
}
function readConfig(userId: string): LockConfig | null {
  try { const raw = localStorage.getItem(keyFor(userId)); return raw ? JSON.parse(raw) as LockConfig : null; } catch { return null; }
}
function bytes(length: number) { const v = new Uint8Array(length); crypto.getRandomValues(v); return v; }
function toArrayBuffer(value: ArrayBuffer | Uint8Array<ArrayBufferLike>): ArrayBuffer {
  if (value instanceof ArrayBuffer) return value;
  const buffer = new ArrayBuffer(value.byteLength);
  new Uint8Array(buffer).set(value);
  return buffer;
}
function derEcdsaToRaw(signature: Uint8Array): Uint8Array {
  if (signature[0] !== 0x30) throw new Error("Invalid ECDSA signature.");
  let offset = 2;
  if (signature[1] & 0x80) offset += (signature[1] & 0x7f);
  if (signature[offset] !== 0x02) throw new Error("Invalid ECDSA signature.");
  const rLength = signature[offset + 1]; const rStart = offset + 2; offset = rStart + rLength;
  if (signature[offset] !== 0x02) throw new Error("Invalid ECDSA signature.");
  const sLength = signature[offset + 1]; const sStart = offset + 2;
  const raw = new Uint8Array(64);
  const r = signature.slice(rStart, rStart + rLength).slice(-32);
  const s = signature.slice(sStart, sStart + sLength).slice(-32);
  raw.set(r, 32 - r.length); raw.set(s, 64 - s.length);
  return raw;
}

export default function AppLockGate({ userId, children }: { userId: string; children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<LockConfig | null>(null);
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState("");
  const [pattern, setPattern] = useState<number[]>([]);
  const [message, setMessage] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const current = readConfig(userId);
    setConfig(current);
    setLocked(Boolean(current?.enabled));
    setReady(true);
  }, [userId]);

  useEffect(() => {
    const onLockNow = () => { const updated = readConfig(userId); setConfig(updated); setLocked(Boolean(updated?.enabled)); };
    const onConfigUpdated = () => { setConfig(readConfig(userId)); };
    window.addEventListener("zynth:lock-now", onLockNow);
    window.addEventListener("zynth:lock-config-updated", onConfigUpdated);
    return () => {
      window.removeEventListener("zynth:lock-now", onLockNow);
      window.removeEventListener("zynth:lock-config-updated", onConfigUpdated);
    };
  }, [userId]);

  useEffect(() => {
    if (!ready || !config?.enabled) return;
    const lock = () => setLocked(true);
    const reset = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(lock, 5 * 60 * 1000);
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") lock(); else reset(); };
    ["pointerdown", "keydown", "touchstart"].forEach(event => window.addEventListener(event, reset, { passive: true }));
    document.addEventListener("visibilitychange", onVisibility);
    reset();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      ["pointerdown", "keydown", "touchstart"].forEach(event => window.removeEventListener(event, reset));
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [ready, config]);

  async function signOutAndRecover() {
    setSigningOut(true);
    localStorage.removeItem(keyFor(userId));
    try {
      const response = await pwaFetch("/auth/signout", { method: "POST" });
      await clearPwaCredential();
      window.location.assign(response.redirected ? response.url : "/login");
    } catch {
      await clearPwaCredential();
      window.location.assign("/login");
    }
  }

  async function unlock(value: string) {
    if (!config) return;
    setMessage("");
    try {
      const actual = await digest(value, config.salt);
      if (actual !== config.verifier) throw new Error("That code or pattern is incorrect.");
      setLocked(false); setPin(""); setPattern([]);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to unlock."); }
  }

  async function unlockWithDevice() {
    if (!config?.credentialId || !config.publicKey || !config.publicKeyAlgorithm || !window.PublicKeyCredential || !navigator.credentials) return;
    try {
      const challenge = bytes(32);
      const credential = await navigator.credentials.get({
        publicKey: {
          challenge,
          rpId: location.hostname,
          allowCredentials: [{ type: "public-key", id: decode(config.credentialId) }],
          userVerification: "required",
          timeout: 60000
        }
      }) as PublicKeyCredential | null;
      const response = credential?.response as AuthenticatorAssertionResponse | undefined;
      if (!credential || !response?.authenticatorData || !response.clientDataJSON || !response.signature) {
        throw new Error("Incomplete device authentication response.");
      }
      if (encode(new Uint8Array(credential.rawId)) !== config.credentialId) throw new Error("Unexpected device credential.");
      const clientData = JSON.parse(new TextDecoder().decode(response.clientDataJSON)) as { type?: string; challenge?: string; origin?: string };
      const toBase64Url = (value: Uint8Array) => encode(value).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
      if (clientData.type !== "webauthn.get" || clientData.challenge !== toBase64Url(challenge) || clientData.origin !== location.origin) {
        throw new Error("Device authentication challenge was not valid.");
      }
      const authData = new Uint8Array(response.authenticatorData);
      if (authData.length < 37 || !(authData[32] & 0x01) || !(authData[32] & 0x04)) throw new Error("Device user verification was not confirmed.");
      const expectedRpHash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(location.hostname)));
      if (expectedRpHash.some((value, index) => value !== authData[index])) throw new Error("Device identity did not match this site.");
      const clientHash = new Uint8Array(await crypto.subtle.digest("SHA-256", response.clientDataJSON));
      const signedData = new Uint8Array(authData.length + clientHash.length);
      signedData.set(authData); signedData.set(clientHash, authData.length);
      const algorithm = config.publicKeyAlgorithm === -7
        ? { name: "ECDSA", namedCurve: "P-256" }
        : config.publicKeyAlgorithm === -257
          ? { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }
          : null;
      if (!algorithm) throw new Error("This device credential uses an unsupported algorithm.");
      const publicKey = await crypto.subtle.importKey("spki", decode(config.publicKey), algorithm, false,
        [config.publicKeyAlgorithm === -7 ? "verify" : "verify"]);
      const verifyAlgorithm = config.publicKeyAlgorithm === -7 ? { name: "ECDSA", hash: "SHA-256" } : { name: "RSASSA-PKCS1-v1_5" };
      const signature = config.publicKeyAlgorithm === -7 ? derEcdsaToRaw(new Uint8Array(response.signature)) : response.signature;
      const valid = await crypto.subtle.verify(verifyAlgorithm, publicKey, toArrayBuffer(signature), toArrayBuffer(signedData));
      if (!valid) throw new Error("Device signature verification failed.");
      setLocked(false); setMessage("");
    } catch { setMessage("Device verification failed or was cancelled. Use your PIN or pattern."); }
  }

  if (!ready) return <div className="zynth-lock-screen" role="status" aria-live="polite"><div className="zynth-lock-card"><div className="zynth-lock-brand"><span>Z</span><b>ZYNTH</b></div><div className="zynth-lock-symbol"><LockKeyhole size={25}/></div><p>Checking this device…</p></div></div>;
  if (!locked || !config?.enabled) return <>{children}</>;

  return <div className="zynth-lock-screen" role="dialog" aria-modal="true" aria-labelledby="zynth-lock-title">
    <div className="zynth-lock-card">
      <div className="zynth-lock-brand"><span>Z</span><b>ZYNTH</b></div>
      <div className="zynth-lock-symbol"><LockKeyhole size={25}/></div>
      <span className="eyebrow">PRIVATE WORKSPACE</span>
      <h1 id="zynth-lock-title">Welcome back.</h1>
      <p>Unlock your ZYNTH workspace to continue.</p>
      {config.method === "pin" ? <form onSubmit={e => { e.preventDefault(); void unlock(pin); }} className="zynth-lock-form">
        <input aria-label="6-digit PIN" autoComplete="off" inputMode="numeric" type="password" maxLength={6} pattern="[0-9]{6}" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="••••••" />
        <button type="submit" className="zynth-lock-submit" disabled={pin.length !== 6}><span>Unlock workspace</span><ArrowRight size={17} aria-hidden="true"/></button>
      </form> : <div className="zynth-lock-pattern">
        <div className="zynth-pattern-grid">{Array.from({length:9},(_,i)=><button type="button" key={i} className={pattern.includes(i)?"selected":""} onPointerDown={event=>{event.preventDefault();setPattern(p=>p.includes(i)?p:[...p,i]);}} onPointerEnter={event=>{if(event.buttons===1)setPattern(p=>p.includes(i)?p:[...p,i]);}} aria-label={`Pattern point ${i+1}`}>{pattern.includes(i)?pattern.indexOf(i)+1:""}</button>)}</div>
        <button type="button" className="zynth-lock-submit" disabled={pattern.length < 4} onClick={()=>void unlock(pattern.join("-"))}><span>Unlock workspace</span><ArrowRight size={17} aria-hidden="true"/></button>
        <button type="button" className="zynth-lock-text-button" onClick={()=>setPattern([])}>Clear pattern</button>
      </div>}
      {config.biometric && config.credentialId && <button type="button" className="zynth-lock-device" onClick={()=>void unlockWithDevice()}><Fingerprint size={18}/> Use Face ID / fingerprint / device unlock</button>}
      {message && <div className="zynth-lock-error" role="alert">{message}</div>}
      <form onSubmit={event => { event.preventDefault(); void signOutAndRecover(); }}><button type="submit" disabled={signingOut} className="zynth-lock-text-button">{signingOut ? "Signing out…" : "Sign out and recover access"}</button></form>
      <div className="zynth-lock-foot"><ShieldCheck size={15}/> Your lock settings stay on this device.</div>
    </div>
  </div>;
}
