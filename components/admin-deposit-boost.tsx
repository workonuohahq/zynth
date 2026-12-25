"use client";
import {useEffect,useState} from "react";
import {Gift,RefreshCw,Save} from "lucide-react";
type Campaign={id:string;name:string;code:string;bonus_pct:number;min_deposit:number;max_bonus:number|null;max_redemptions:number|null;per_user_limit:number;eligibility:string;starts_at:string|null;ends_at:string|null;enabled:boolean};
const empty={name:"",code:"",bonusPct:"10",minDeposit:"0",maxBonus:"",maxRedemptions:"",perUserLimit:"1",eligibility:"all",startsAt:"",endsAt:"",enabled:false};
const local=(v:string|null)=>{if(!v)return "";const d=new Date(v);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
export default function AdminDepositBoost(){
 const [items,setItems]=useState<Campaign[]>([]),[form,setForm]=useState<any>(empty),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 async function load(){try{const r=await fetch("/api/admin/deposit-boost",{cache:"no-store"});const d=await r.json();if(!r.ok)throw new Error(d.error);setItems(d.campaigns||[]);}catch(e:any){setNotice(e.message||"Unable to load campaigns.");}}
 useEffect(()=>{load()},[]);
 const set=(k:string,v:any)=>setForm((x:any)=>({...x,[k]:v}));
 function edit(c:Campaign){setForm({id:c.id,name:c.name,code:c.code,bonusPct:String(c.bonus_pct),minDeposit:String(c.min_deposit),maxBonus:c.max_bonus==null?"":String(c.max_bonus),maxRedemptions:c.max_redemptions==null?"":String(c.max_redemptions),perUserLimit:String(c.per_user_limit),eligibility:c.eligibility,startsAt:local(c.starts_at),endsAt:local(c.ends_at),enabled:c.enabled});setNotice("");}
 async function save(){setBusy(true);setNotice("");try{const r=await fetch("/api/admin/deposit-boost",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({...form,startsAt:form.startsAt?new Date(form.startsAt).toISOString():null,endsAt:form.endsAt?new Date(form.endsAt).toISOString():null})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Unable to save campaign.");setNotice("Deposit Boost campaign saved.");setForm(empty);await load();}catch(e:any){setNotice(e.message||"Unable to save campaign.");}finally{setBusy(false);}}
 return <section className="admin-card" style={{display:"grid",gap:16}}>
  <div className="admin-card-head"><div><span className="muted">PROMOTIONAL FUNDING</span><h2><Gift size={19} style={{verticalAlign:"-3px",marginRight:8}}/>Deposit Boost</h2><p>Create controlled bonus campaigns for qualifying new allocations and existing-position top-ups.</p></div><button className="ghost" onClick={load}><RefreshCw size={14}/> Refresh</button></div>
  {notice&&<div className="admin-notice">{notice}</div>}
  <div className="settings-grid">
   <label><span>Campaign name</span><input value={form.name} onChange={e=>set("name",e.target.value)} placeholder="Welcome Boost"/></label>
   <label><span>Promotion code</span><input value={form.code} onChange={e=>set("code",e.target.value.toUpperCase().replace(/\s/g,""))} placeholder="WELCOME10" maxLength={32}/></label>
   <label><span>Bonus percentage</span><input type="number" min="0.01" max="100" step="0.01" value={form.bonusPct} onChange={e=>set("bonusPct",e.target.value)}/></label>
   <label><span>Minimum qualifying deposit (₦)</span><input type="number" min="0" value={form.minDeposit} onChange={e=>set("minDeposit",e.target.value)}/></label>
   <label><span>Maximum bonus per deposit (₦, optional)</span><input type="number" min="1" value={form.maxBonus} onChange={e=>set("maxBonus",e.target.value)}/></label>
   <label><span>Total campaign redemptions (optional)</span><input type="number" min="1" value={form.maxRedemptions} onChange={e=>set("maxRedemptions",e.target.value)}/></label>
   <label><span>Uses per member</span><input type="number" min="1" step="1" value={form.perUserLimit} onChange={e=>set("perUserLimit",e.target.value)}/></label>
   <label><span>Eligible funding</span><select value={form.eligibility} onChange={e=>set("eligibility",e.target.value)}><option value="all">New allocations and top-ups</option><option value="new">New allocations only</option><option value="topup">Existing-position top-ups only</option></select></label>
   <label><span>Starts (optional)</span><input type="datetime-local" value={form.startsAt} onChange={e=>set("startsAt",e.target.value)}/></label>
   <label><span>Ends (optional)</span><input type="datetime-local" value={form.endsAt} onChange={e=>set("endsAt",e.target.value)}/></label>
  </div>
  <label className="toggle-row"><span><b>Campaign active</b><small>Only active campaigns within their validity window can be applied.</small></span><input type="checkbox" checked={!!form.enabled} onChange={e=>set("enabled",e.target.checked)}/></label>
  <div style={{display:"flex",justifyContent:"flex-end",gap:9}}><button className="ghost" onClick={()=>setForm(empty)}>Clear</button><button className="primary save-settings" onClick={save} disabled={busy}>{busy?"Saving…":<><Save size={15}/> {form.id?"Update campaign":"Create campaign"}</>}</button></div>
  <div style={{display:"grid",gap:9}}><div className="muted">CAMPAIGN REGISTER</div>{items.map(c=><div key={c.id} style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",padding:"13px 14px",border:"1px solid var(--admin-border,#ddd)",borderRadius:12,flexWrap:"wrap"}}><div><b>{c.name}</b><div style={{fontSize:12,opacity:.7,marginTop:4}}>{c.code} · {c.bonus_pct}% · {c.eligibility==="all"?"New + top-ups":c.eligibility==="new"?"New allocations":"Top-ups"} · {c.max_bonus?"Cap ₦"+Number(c.max_bonus).toLocaleString("en-NG"):"No bonus cap"}</div></div><div style={{display:"flex",alignItems:"center",gap:10}}><span style={{fontSize:11,fontWeight:700,color:c.enabled?"#16a34a":"#888"}}>{c.enabled?"ACTIVE":"PAUSED"}</span><button className="details" onClick={()=>edit(c)}>Edit</button></div></div>)}{!items.length&&<div className="admin-empty">No promotional campaigns have been created.</div>}</div>
  <small style={{opacity:.7}}>Bonus amounts are snapshotted when the deposit is submitted, but credited only after approval. Changing or pausing a campaign never alters an existing pending request.</small>
 </section>;
}
