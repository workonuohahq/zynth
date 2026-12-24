"use client";
import {useEffect,useMemo,useState} from "react";
import {RefreshCw,Search,ShieldCheck,UserPlus,Users} from "lucide-react";

export default function AdminTraders({onSaved,refreshKey}:{onSaved:()=>void;refreshKey?:number}){
 const[data,setData]=useState<any>({traders:[],users:[]});
 const[loading,setLoading]=useState(true);
 const[busy,setBusy]=useState("");
 const[query,setQuery]=useState("");
 const[notice,setNotice]=useState("");
 async function load(){
  setLoading(true);
  try{const r=await fetch("/api/admin/traders",{cache:"no-store"});const j=await r.json();if(!r.ok)throw new Error(j.error||"Unable to load traders.");setData({traders:j.traders||[],users:j.users||[]});}
  catch(e:any){setNotice(e?.message||"Unable to load traders.");}
  finally{setLoading(false);}
 }
 useEffect(()=>{load()},[refreshKey]);
 async function promote(userId:string){
  if(!window.confirm("Grant this account the ZYNTH Trader role and access to XRP Arbitrage Intelligence?"))return;
  setBusy(userId);setNotice("");
  try{const r=await fetch("/api/admin/traders",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"promote",userId})});const j=await r.json();if(!r.ok)throw new Error(j.error||"Unable to assign Trader role.");setNotice("Trader access granted.");await load();onSaved();}
  catch(e:any){setNotice(e?.message||"Unable to assign Trader role.");}
  finally{setBusy("");}
 }
 const filtered=useMemo(()=>data.users.filter((u:any)=>[u.full_name,u.email].join(" ").toLowerCase().includes(query.toLowerCase())),[data.users,query]);
 return <section className="admin-section trader-command-center">
  <div className="trader-command-hero"><div><div className="trader-command-kicker"><ShieldCheck size={12}/> TRADER ACCESS <i>ARBI-SCAN</i></div><h2>Manage access to XRP market intelligence.</h2><p>Only accounts assigned the Trader role can use the scanner. Market data is public; exchange credentials are never requested.</p></div><div className="trader-command-badge"><Users size={15}/><strong>{data.traders.length}</strong><span>active traders</span></div></div>
  {notice&&<div className="admin-notice">{notice}</div>}
  <section className="admin-card"><div className="admin-card-head"><div><span className="muted">TRADER REGISTER</span><h2>Current traders</h2><p>Administrator-controlled access to the ZYNTH Trader workspace.</p></div><button className="details" onClick={load} disabled={loading}><RefreshCw size={13}/> Refresh</button></div>
   {loading?<div className="admin-empty">Loading Trader register…</div>:data.traders.length?<div className="admin-table">{data.traders.map((t:any)=><div className="admin-row" key={t.id}><div className="admin-person"><span className="avatar">{String(t.display_name||t.full_name||"T").slice(0,1).toUpperCase()}</span><span><b>{t.display_name||t.full_name||"Trader"}</b><small>{t.email||"Email unavailable"}</small></span></div><span>{t.account_status||"active"}</span><span>{t.profile?.status||"Trader role active"}</span><span className="status-settled">Enabled</span></div>)}</div>:<div className="admin-empty">No Trader accounts have been assigned yet.</div>}
  </section>
  <section className="admin-card"><div className="admin-card-head"><div><span className="muted">ACCESS MANAGEMENT</span><h2>Grant Trader access</h2><p>Select an existing ZYNTH account. Role assignment remains administrator-controlled.</p></div></div>
   <label className="admin-search"><Search size={14}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name or email"/></label>
   {loading?<div className="admin-empty">Loading eligible accounts…</div>:filtered.length?<div className="admin-table">{filtered.slice(0,30).map((u:any)=><div className="admin-row" key={u.id}><div className="admin-person"><span className="avatar">{String(u.full_name||u.email||"U").slice(0,1).toUpperCase()}</span><span><b>{u.full_name||"ZYNTH member"}</b><small>{u.email||"Email unavailable"}</small></span></div><span>{u.account_status}</span><button className="approve" disabled={busy===u.id} onClick={()=>promote(u.id)}><UserPlus size={13}/>{busy===u.id?"Assigning…":"Make Trader"}</button></div>)}</div>:<div className="admin-empty">No eligible accounts match this search.</div>}
  </section>
 </section>;
}
