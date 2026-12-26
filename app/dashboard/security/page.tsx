"use client";

import {useEffect,useState} from "react";
import Link from "next/link";
import {ArrowLeft,Activity,AlertTriangle,CheckCircle2,ChevronDown,Clock3,KeyRound,LockKeyhole,LogOut,Monitor,RefreshCw,ShieldAlert,ShieldCheck,Smartphone,TabletSmartphone,UserRound} from "lucide-react";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";

const fmt=(v:any)=>v?new Date(v).toLocaleString("en-NG",{dateStyle:"medium",timeStyle:"short"}):"—";
const deviceIcon=(t:string)=>t==="mobile"?Smartphone:t==="tablet"?TabletSmartphone:Monitor;

export default function SecurityPage(){
 const[data,setData]=useState<any>({devices:[],sessions:[],events:[],alerts:[],withdrawal_pin:{configured:false}});
 const[loading,setLoading]=useState(true),[busy,setBusy]=useState<string|null>(null),[message,setMessage]=useState("");
 const[pin,setPin]=useState(""),[newPin,setNewPin]=useState(""),[pinMode,setPinMode]=useState<"set"|"change"|"reset">("set"),[pinBusy,setPinBusy]=useState(false),[pinMsg,setPinMsg]=useState("");
 const supabase=createSupabaseBrowserClient();

 async function forceSignOut(){
  try{await supabase.auth.signOut({scope:"local"});}catch{}
  window.location.replace("/login?reason=session_replaced");
 }
 async function load(){
  setLoading(true);
  try{
   const heartbeat=await fetch("/api/security/session",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"heartbeat"}),cache:"no-store"});
   const hb=await heartbeat.json().catch(()=>null);
   if(!heartbeat.ok||hb?.active!==true){await forceSignOut();return;}
   const {data:result,error}=await supabase.rpc("zynth_security_center");
   if(error||!result){setMessage("Security information is temporarily unavailable. Please refresh.");}
   else{setData(result);setPinMode(result.withdrawal_pin?.configured?"change":"set");}
  }catch{setMessage("Unable to verify this device session. Please sign in again.");}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[]);

 async function revoke(id:string){
  setBusy(id);setMessage("");
  const r=await fetch("/api/security/session",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"revoke",sessionId:id})});
  const j=await r.json().catch(()=>null);
  setMessage(!r.ok||!j?.ok?"We couldn't sign out that session. Please try again.":"Session signed out.");
  if(r.ok)await load();
  setBusy(null);
 }
 async function revokeDevice(id:string){
  if(!window.confirm("Revoke this device and its active session?"))return;
  setBusy("device:"+id);setMessage("");
  const r=await fetch("/api/security/session",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"revoke_device",deviceId:id})});
  const j=await r.json().catch(()=>null);
  setMessage(!r.ok||!j?.ok?"We couldn't revoke that device. Please try again.":"Device access revoked.");
  if(r.ok)await load();
  setBusy(null);
 }
 async function savePin(){
  setPinBusy(true);setPinMsg("");
  const action=pinMode==="set"?"set":"change";
  const r=await fetch("/api/security/withdrawal-pin",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action,pin:newPin,newPin,currentPin:pin})});
  const j=await r.json().catch(()=>null);
  if(!r.ok){setPinMsg(j?.error||"Unable to update withdrawal PIN.");setPinBusy(false);return;}
  setPinMsg(pinMode==="set"?"Withdrawal PIN configured.":"Withdrawal PIN updated.");
  setPin("");setNewPin("");setPinMode("change");await load();setPinBusy(false);
 }
 const pinConfigured=Boolean(data.withdrawal_pin?.configured);
 const status=data.security_status==="GOOD"?"GOOD":"REVIEW";
 const sessions=(data.sessions||[]).slice(0,3),devices=(data.devices||[]).slice(0,3),events=(data.events||[]).slice(0,3),alerts=(data.alerts||[]).slice(0,3);

 return <section className="dashboard-content security-page">
  <header className="dashboard-header premium-header security-page-header">
   <div>
    <Link href="/dashboard" className="text-action"><ArrowLeft size={14}/> Back to dashboard</Link>
    <div className="eyebrow-row"><span className="eyebrow">ZYNTH / SECURITY CENTRE</span><span className="live-dot"><i/> LIVE PROTECTION</span></div>
    <h1>Your account. Your control.</h1>
    <p>Manage sign-in access, device history and withdrawal protection in one place.</p>
   </div>
   <button className="fund-btn secondary-dark" onClick={load} disabled={loading}><RefreshCw size={16} className={loading?"spin":""}/> Refresh</button>
  </header>

  <section className="security-overview panel">
   <div className="security-overview-mark"><ShieldCheck size={25}/></div>
   <div className="security-overview-copy">
    <span className="muted">ACCOUNT SECURITY</span>
    <h2>{status==="GOOD"?"You're protected.":"A security review is recommended."}</h2>
    <p>{status==="GOOD"?"Your account has no high-risk security alerts at this time.":"Review the alerts below and confirm your protection settings."}</p>
   </div>
   <div className="security-overview-meta"><span className={status==="GOOD"?"security-state-good":"security-state-review"}><i/>{status==="GOOD"?"GOOD STANDING":"REVIEW REQUIRED"}</span><small>{Number(data.security_alert_count||0)} security alert{Number(data.security_alert_count||0)===1?"":"s"}</small></div>
  </section>

  {message&&<div className="security-feedback" role="status">{message}</div>}

  <div className="security-accordion-list">
   <details className="security-section" open>
    <summary className="security-section-summary">
     <span className="security-section-icon"><LockKeyhole size={18}/></span>
     <span className="security-section-heading"><b>Withdrawal protection</b><small>Manage your 6-digit withdrawal PIN</small></span>
     <span className="security-section-state">{pinConfigured?"PIN ACTIVE":"SETUP REQUIRED"}</span><ChevronDown className="security-chevron" size={18}/>
    </summary>
    <div className="security-section-content">
     <div className="security-pin-status"><span><b>{pinConfigured?"PIN is configured":"No withdrawal PIN yet"}</b><small>{pinConfigured&&data.withdrawal_pin?.last_changed_at?"Last changed "+fmt(data.withdrawal_pin.last_changed_at):"A withdrawal PIN is required before withdrawals can be submitted."}</small></span>
      {data.withdrawal_pin?.locked_until&&new Date(data.withdrawal_pin.locked_until)>new Date()&&<strong className="security-risk">Locked until {fmt(data.withdrawal_pin.locked_until)}</strong>}
     </div>
     <div className="security-tabs">
      <button className={pinMode==="set"&&!pinConfigured?"active":""} onClick={()=>setPinMode("set")} disabled={pinConfigured}>Set</button>
      <button className={pinMode==="change"&&pinConfigured?"active":""} onClick={()=>setPinMode("change")} disabled={!pinConfigured}>Change</button>
      <button className={pinMode==="reset"?"active":""} onClick={()=>setPinMode("reset")} disabled={!pinConfigured}>Reset</button>
     </div>
     {((pinMode==="set"&&!pinConfigured)||pinConfigured)&&<div className="security-pin-form">
      {(pinMode!=="set"||pinConfigured)&&<label>Current PIN<input inputMode="numeric" maxLength={6} type="password" autoComplete="off" value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,""))}/></label>}
      <label>New PIN<input inputMode="numeric" maxLength={6} type="password" autoComplete="new-password" value={newPin} onChange={e=>setNewPin(e.target.value.replace(/\D/g,""))}/></label>
      <button className="fund-btn" onClick={savePin} disabled={pinBusy||newPin.length!==6}>{pinBusy?"Updating…":pinMode==="set"?"Set PIN":pinMode==="reset"?"Reset PIN":"Change PIN"}</button>
      {pinMode==="reset"&&<small className="muted">A forgotten PIN requires support-assisted account recovery.</small>}
      {pinMsg&&<div className="notice">{pinMsg}</div>}
     </div>}
    </div>
   </details>

   <details className="security-section" open>
    <summary className="security-section-summary">
     <span className="security-section-icon"><Monitor size={18}/></span>
     <span className="security-section-heading"><b>Device & session history</b><small>One account can be active on one device at a time</small></span>
     <span className="security-section-state">{sessions.filter((s:any)=>s.active).length} ACTIVE</span><ChevronDown className="security-chevron" size={18}/>
    </summary>
    <div className="security-section-content">
     <div className="security-policy-note"><ShieldCheck size={17}/><span><b>Single-device protection is enabled.</b><small>When a new device signs in, the previous device loses access automatically.</small></span></div>
     <div className="security-subheading"><div><b>Recent sessions</b><small>Showing the latest {sessions.length} of 3 retained records</small></div><span>{sessions.length}/3</span></div>
     {loading?<div className="security-loading"><RefreshCw className="spin" size={18}/> Checking sessions…</div>:sessions.length?<div className="security-list">{sessions.map((s:any)=>{const Device=deviceIcon(s.device_type);const active=s.active===true||(s.active===undefined&&s.current===true);const signedOut=s.active===false||Boolean(s.revoked_at);return <article className={"security-row "+(active?"current":"")} key={s.id}>
      <span className="security-device-icon"><Device size={19}/></span>
      <span className="security-row-copy"><b>{s.current&&active?"This device":s.device_type==="mobile"?"Mobile device":s.device_type==="tablet"?"Tablet":"Desktop device"}</b><small>{s.browser_name||"Browser"} · {s.os_name||"Unknown OS"}</small><small>Last active {fmt(s.last_seen_at)}</small></span>
      {active?<span className="security-current"><i/> {s.current?"Active now":"Active"}</span>:signedOut?<span className="security-history-state">Signed out</span>:<span className="security-history-state">Previous</span>}
     </article>})}</div>:<div className="security-empty">No session history recorded yet.</div>}
     <div className="security-subheading security-devices-heading"><div><b>Known devices</b><small>Only your three most recently used devices are retained</small></div><span>{devices.length}/3</span></div>
     {devices.length?<div className="security-list">{devices.map((d:any)=>{const Device=deviceIcon(d.device_type);const revoked=Boolean(d.revoked_at);return <article className="security-row" key={d.id}>
      <span className="security-device-icon"><Device size={19}/></span>
      <span className="security-row-copy"><b>{d.device_name||"ZYNTH device"}</b><small>{d.browser_name||"Browser"} · {d.os_name||"Unknown OS"}</small><small>Last active {fmt(d.last_seen_at)}</small></span>
      {revoked?<span className="security-history-state">Revoked</span>:<button className="danger-link" onClick={()=>revokeDevice(d.id)} disabled={busy!==null}>{busy==="device:"+d.id?"Revoking…":"Revoke"}</button>}
     </article>})}</div>:<div className="security-empty">No known devices yet.</div>}
    </div>
   </details>

   <details className="security-section">
    <summary className="security-section-summary">
     <span className="security-section-icon"><Activity size={18}/></span>
     <span className="security-section-heading"><b>Sign-in activity</b><small>Your three most recent authentication events</small></span>
     <span className="security-section-state">{events.length}/3</span><ChevronDown className="security-chevron" size={18}/>
    </summary>
    <div className="security-section-content">
     {events.length?<div className="security-list">{events.map((e:any)=><article className="security-row" key={e.id}>
      <span className="security-device-icon"><UserRound size={18}/></span>
      <span className="security-row-copy"><b>{String(e.event_type).replaceAll("_"," ")}</b><small>{fmt(e.created_at)} · {e.success?"Successful":"Unsuccessful"}</small><small>{e.failure_reason||"Authentication event"}</small></span>
      <span className={e.success?"security-current":"security-risk"}>{e.success?"OK":"Review"}</span>
     </article>)}</div>:<div className="security-empty">No recent sign-in activity.</div>}
    </div>
   </details>

   <details className="security-section">
    <summary className="security-section-summary">
     <span className="security-section-icon"><ShieldAlert size={18}/></span>
     <span className="security-section-heading"><b>Security alerts</b><small>Events that may need your attention</small></span>
     <span className="security-section-state">{alerts.length} SHOWN</span><ChevronDown className="security-chevron" size={18}/>
    </summary>
    <div className="security-section-content">
     {alerts.length?<div className="security-list">{alerts.map((a:any)=><article className="security-row" key={a.source+":"+a.id}>
      <span className="security-device-icon"><AlertTriangle size={18}/></span>
      <span className="security-row-copy"><b>{String(a.event_type).replaceAll("_"," ")}</b><small>{a.source} · {fmt(a.created_at)}</small><small>{a.failure_reason||"Review this security event."}</small></span>
      <span className="security-risk">{Number(a.risk_score||0)}/100</span>
     </article>)}</div>:<div className="security-empty"><CheckCircle2 size={17}/> No active security alerts.</div>}
    </div>
   </details>

   <details className="security-section">
    <summary className="security-section-summary">
     <span className="security-section-icon"><KeyRound size={18}/></span>
     <span className="security-section-heading"><b>Additional sign-in protection</b><small>Two-factor authentication status</small></span>
     <span className="security-section-state">NOT ENABLED</span><ChevronDown className="security-chevron" size={18}/>
    </summary>
    <div className="security-section-content security-mfa-content">
     <p>Multi-factor authentication is not currently enabled for this account. ZYNTH will show this control here when the feature is ready; it is not represented as active protection.</p>
    </div>
   </details>
  </div>
 </section>;
}
