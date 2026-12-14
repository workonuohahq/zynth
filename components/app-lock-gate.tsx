"use client";

import { useEffect, useRef, useState } from "react";
import { Fingerprint, LockKeyhole, ShieldCheck } from "lucide-react";

type LockConfig = { version: 1; enabled: boolean; method: "pin" | "pattern"; salt: string; verifier: string; biometric?: boolean; credentialId?: string };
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

export default function AppLockGate({ userId, children }: { userId: string; children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<LockConfig | null>(null);
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState("");
  const [pattern, setPattern] = useState<number[]>([]);
  const [message, setMessage] = useState("");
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
    if (!config?.credentialId || !window.PublicKeyCredential || !navigator.credentials) return;
    try {
      const credential = await navigator.credentials.get({
        publicKey: {
          challenge: bytes(32),
          allowCredentials: [{ type: "public-key", id: decode(config.credentialId) }],
          userVerification: "required",
          timeout: 60000
        }
      }) as PublicKeyCredential | null;
      const response = credential?.response as AuthenticatorAssertionResponse | undefined;
      if (!response?.authenticatorData || !(new Uint8Array(response.authenticatorData)[32] & 0x04) || !response.signature?.byteLength) {
        throw new Error("Your device did not confirm local user verification.");
      }
      setLocked(false); setMessage("");
    } catch { setMessage("Device verification was cancelled or unavailable. Use your PIN or pattern."); }
  }

  if (!ready) return <>{children}</>;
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
        <button disabled={pin.length !== 6}>Unlock</button>
      </form> : <div className="zynth-lock-pattern">
        <div className="zynth-pattern-grid">{Array.from({length:9},(_,i)=><button type="button" key={i} className={pattern.includes(i)?"selected":""} onClick={()=>setPattern(p=>p.includes(i)?p:[...p,i])} aria-label={`Pattern point ${i+1}`}>{pattern.includes(i)?pattern.indexOf(i)+1:""}</button>)}</div>
        <button type="button" disabled={pattern.length < 4} onClick={()=>void unlock(pattern.join("-"))}>Unlock with pattern</button>
        <button type="button" className="zynth-lock-text-button" onClick={()=>setPattern([])}>Clear pattern</button>
      </div>}
      {config.biometric && config.credentialId && <button type="button" className="zynth-lock-device" onClick={()=>void unlockWithDevice()}><Fingerprint size={18}/> Use Face ID / fingerprint / device unlock</button>}
      {message && <div className="zynth-lock-error" role="alert">{message}</div>}
      <form action="/auth/signout" method="post"><button type="submit" className="zynth-lock-text-button">Sign out and recover access</button></form>
      <div className="zynth-lock-foot"><ShieldCheck size={15}/> Your lock settings stay on this device.</div>
    </div>
  </div>;
}
