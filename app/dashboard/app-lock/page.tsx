"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Fingerprint, KeyRound, LockKeyhole, ShieldCheck } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type LockConfig = { version: 1; enabled: boolean; method: "pin" | "pattern"; salt: string; verifier: string; biometric?: boolean; credentialId?: string; publicKey?: string; publicKeyAlgorithm?: number };
const encode = (v: Uint8Array) => btoa(Array.from(v, byte => String.fromCharCode(byte)).join(""));
const decode = (v: string) => Uint8Array.from(atob(v), c => c.charCodeAt(0));
const random = (n: number) => { const v = new Uint8Array(n); crypto.getRandomValues(v); return v; };
const storageKey = (id: string) => `zynth:app-lock:v1:${id}`;
async function digest(value: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(value), "PBKDF2", false, ["deriveBits"]);
  const result = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: decode(salt), iterations: 310000, hash: "SHA-256" }, key, 256);
  return encode(new Uint8Array(result));
}

export default function AppLockSettingsPage() {
  const [userId,setUserId]=useState("");
  const [method,setMethod]=useState<"pin"|"pattern">("pin");
  const [pin,setPin]=useState("");
  const [confirmPin,setConfirmPin]=useState("");
  const [pattern,setPattern]=useState<number[]>([]);
  const [confirmPattern,setConfirmPattern]=useState<number[]>([]);
  const [stage,setStage]=useState<"create"|"confirm">("create");
  const [config,setConfig]=useState<LockConfig|null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);

  useEffect(()=>{(async()=>{const {data}=await createSupabaseBrowserClient().auth.getUser();if(data.user){setUserId(data.user.id);try{const raw=localStorage.getItem(storageKey(data.user.id));if(raw){const saved=JSON.parse(raw) as LockConfig;setConfig(saved);setMethod(saved.method);}}catch{}}})();},[]);

  async function save() {
    if(!userId)return;
    const value=method==="pin"?pin:pattern.join("-");
    const confirmation=method==="pin"?confirmPin:confirmPattern.join("-");
    if(method==="pin"&&!/^\d{6}$/.test(value)){setMessage("Enter exactly six digits.");return;}
    if(method==="pattern"&&pattern.length<4){setMessage("Connect at least four different points.");return;}
    if(value!==confirmation){setMessage("The two entries do not match. Try again.");return;}
    setBusy(true);setMessage("");
    try{
      const salt=encode(random(16));
      const verifier=await digest(value,salt);
      const next:LockConfig={version:1,enabled:true,method,salt,verifier,biometric:false};
      localStorage.setItem(storageKey(userId),JSON.stringify(next));
      setConfig(next);window.dispatchEvent(new Event("zynth:lock-config-updated"));setPin("");setConfirmPin("");setPattern([]);setConfirmPattern([]);setStage("create");
      setMessage("App lock saved on this device.");
    }catch{setMessage("Unable to save this lock on your device.");}
    finally{setBusy(false);}
  }

  async function enableDeviceUnlock() {
    if(!userId||!window.PublicKeyCredential||!navigator.credentials){setMessage("This browser does not support device authentication.");return;}
    setBusy(true);setMessage("");
    try{
      if(!config?.enabled)throw new Error("Set and save a PIN or pattern first.");
      const credential=await navigator.credentials.create({publicKey:{
        challenge:random(32),
        rp:{name:"ZYNTH",id:location.hostname},
        user:{id:random(32),name:"zynth-device",displayName:"ZYNTH device"},
        pubKeyCredParams:[{type:"public-key",alg:-7},{type:"public-key",alg:-257}],
        authenticatorSelection:{authenticatorAttachment:"platform",residentKey:"preferred",userVerification:"required"},
        timeout:60000,
        attestation:"none"
      }}) as PublicKeyCredential|null;
      if(!credential)throw new Error("No device credential was created.");
      const response=credential.response as AuthenticatorAttestationResponse;
      const publicKey=response.getPublicKey?.();
      const publicKeyAlgorithm=response.getPublicKeyAlgorithm?.();
      if(!publicKey||!publicKeyAlgorithm||![-7,-257].includes(publicKeyAlgorithm))throw new Error("This device did not provide a supported local verification key.");
      const next={...config,biometric:true,credentialId:encode(new Uint8Array(credential.rawId)),publicKey:encode(new Uint8Array(publicKey)),publicKeyAlgorithm} as LockConfig;
      localStorage.setItem(storageKey(userId),JSON.stringify(next));setConfig(next);window.dispatchEvent(new Event("zynth:lock-config-updated"));
      setMessage("Device unlock is enabled. Your phone will request its own biometric or screen-lock verification.");
    }catch(error){setMessage(error instanceof Error?error.message:"Device unlock could not be enabled.");}
    finally{setBusy(false);}
  }

  function disable() {
    if(!userId)return;
    localStorage.removeItem(storageKey(userId));setConfig(null);window.dispatchEvent(new Event("zynth:lock-config-updated"));setMessage("App lock removed from this device.");
  }

  return <section className="dashboard-content app-lock-page">
    <header className="dashboard-header"><div><Link href="/dashboard/account" className="text-action"><ArrowLeft size={14}/> Back to account</Link><span className="eyebrow">ZYNTH / DEVICE SECURITY</span><h1>App lock.</h1><p>Choose how to reopen your private ZYNTH workspace on this device.</p></div></header>
    <div className="account-page-grid">
      <section className="panel app-lock-panel">
        <div className="profile-avatar"><LockKeyhole size={23}/></div><span className="muted">LOCAL DEVICE LOCK</span><h2>{config?.enabled?"App lock is active":"Protect this device"}</h2>
        <p>Choose a six-digit PIN or a pattern. Your verifier is stored on this device; ZYNTH does not receive or store your PIN, pattern, face or fingerprint.</p>
        <div className="app-lock-methods">
          <button type="button" className={method==="pin"?"active":""} onClick={()=>{setMethod("pin");setStage("create");}}><KeyRound size={17}/> 6-digit PIN</button>
          <button type="button" className={method==="pattern"?"active":""} onClick={()=>{setMethod("pattern");setStage("create");}}><LockKeyhole size={17}/> Pattern</button>
        </div>
        {method==="pin"?<div className="app-lock-inputs">
          <label>Create PIN<input inputMode="numeric" type="password" autoComplete="new-password" maxLength={6} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="6 digits"/></label>
          <label>Confirm PIN<input inputMode="numeric" type="password" autoComplete="new-password" maxLength={6} value={confirmPin} onChange={e=>setConfirmPin(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="Repeat PIN"/></label>
        </div>:<div className="app-lock-pattern-setup">
          <p>{stage==="create"?"Draw a pattern using at least four points.":"Draw the same pattern again to confirm."}</p>
          <div className="zynth-pattern-grid">{Array.from({length:9},(_,i)=><button type="button" key={i} className={(stage==="create"?pattern:confirmPattern).includes(i)?"selected":""} onPointerDown={event=>{event.preventDefault();stage==="create"?setPattern(p=>p.includes(i)?p:[...p,i]):setConfirmPattern(p=>p.includes(i)?p:[...p,i]);}} onPointerEnter={event=>{if(event.buttons===1)stage==="create"?setPattern(p=>p.includes(i)?p:[...p,i]):setConfirmPattern(p=>p.includes(i)?p:[...p,i]);}}>{(stage==="create"?pattern:confirmPattern).includes(i)?(stage==="create"?pattern:confirmPattern).indexOf(i)+1:""}</button>)}</div>
          <div className="app-lock-inline-actions"><button type="button" className="text-action" onClick={()=>stage==="create"?setPattern([]):setConfirmPattern([])}>Clear</button>{stage==="create"&&<button type="button" className="text-action" onClick={()=>{if(pattern.length>=4)setStage("confirm");else setMessage("Connect at least four points.");}}>Continue</button>}</div>
        </div>}
        <button className="fund-btn app-lock-save" onClick={()=>void save()} disabled={busy||!userId||(method==="pattern"&&stage!=="confirm")}>{busy?"Saving…":"Save app lock"}</button>
        {config?.enabled&&<button type="button" className="fund-btn secondary-dark" onClick={()=>window.dispatchEvent(new Event("zynth:lock-now"))}>Lock now</button>}
        {config?.enabled&&<button className="fund-btn secondary-dark" onClick={disable}>Remove app lock on this device</button>}
        <div className="account-note"><b>Recovery</b><p>If you forget the PIN or pattern, sign out and sign back in to this device, then configure a new app lock. This does not change your account password or server-side sign-in.</p></div>
      </section>
      <section className="panel app-lock-panel">
        <div className="profile-avatar"><Fingerprint size={23}/></div><span className="muted">OPTIONAL DEVICE AUTHENTICATION</span><h2>Face ID or fingerprint.</h2>
        <p>Where supported, your phone can verify you with its built-in authenticator. Depending on the device, it may use Face ID, fingerprint, or the phone's screen-lock credential. ZYNTH never receives the biometric itself.</p>
        <button className="fund-btn app-lock-save" onClick={()=>void enableDeviceUnlock()} disabled={busy||!config?.enabled}><Fingerprint size={17}/> {config?.biometric?"Re-register device unlock":"Enable device unlock"}</button>
        <div className="account-note">Device unlock is available only on supported browsers and devices. Keep your PIN or pattern as a fallback.</div>
      </section>
      <section className="panel app-lock-panel">
        <div className="profile-avatar"><ShieldCheck size={23}/></div><span className="muted">HOW IT WORKS</span><h2>Simple by design.</h2>
        <div className="security-item"><LockKeyhole size={18}/><div><b>Automatic lock</b><small>The workspace locks when the app is backgrounded or after five minutes without activity.</small></div></div>
        <div className="security-item"><KeyRound size={18}/><div><b>Local-only PIN or pattern</b><small>A salted PBKDF2 verifier stays in this browser's local storage. It is not sent to ZYNTH.</small></div></div>
        <div className="account-note">This is an additional privacy screen, not a replacement for account authentication or server-side authorization. A person with developer access to the browser can bypass client-side controls.</div>
      </section>
    </div>
    {message&&<div className="notice app-lock-message" role="status">{message}</div>}
  </section>;
}
