"use client";

import {useEffect,useMemo,useState} from "react";
import {BadgePercent,CalendarClock,CheckCircle2,Gift,PauseCircle,PencilLine,Plus,RefreshCw,Save,Tag,Users} from "lucide-react";

type Campaign={id:string;name:string;code:string;bonus_pct:number;min_deposit:number;max_bonus:number|null;max_redemptions:number|null;per_user_limit:number;eligibility:string;starts_at:string|null;ends_at:string|null;enabled:boolean};
const empty={name:"",code:"",bonusPct:"10",minDeposit:"0",maxBonus:"",maxRedemptions:"",perUserLimit:"1",eligibility:"all",startsAt:"",endsAt:"",enabled:false};
const local=(v:string|null)=>{if(!v)return "";const d=new Date(v);const pad=(n:number)=>String(n).padStart(2,"0");return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;};
const money=(v:number)=>"₦"+Number(v||0).toLocaleString("en-NG",{maximumFractionDigits:2});

export default function AdminDepositBoost(){
 const [items,setItems]=useState<Campaign[]>([]),[form,setForm]=useState<any>(empty),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[notice,setNotice]=useState("");
 const editing=Boolean(form.id);
 const activeCount=useMemo(()=>items.filter(x=>x.enabled).length,[items]);
 async function load(){setLoading(true);try{const r=await fetch("/api/admin/deposit-boost",{cache:"no-store"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Unable to load campaigns.");setItems(d.campaigns||[]);}catch(e:any){setNotice(e.message||"Unable to load campaigns.");}finally{setLoading(false);}}
 useEffect(()=>{load()},[]);
 const set=(k:string,v:any)=>setForm((x:any)=>({...x,[k]:v}));
 function edit(c:Campaign){setForm({id:c.id,name:c.name,code:c.code,bonusPct:String(c.bonus_pct),minDeposit:String(c.min_deposit),maxBonus:c.max_bonus==null?"":String(c.max_bonus),maxRedemptions:c.max_redemptions==null?"":String(c.max_redemptions),perUserLimit:String(c.per_user_limit),eligibility:c.eligibility,startsAt:local(c.starts_at),endsAt:local(c.ends_at),enabled:c.enabled});setNotice("");}
 function reset(){setForm(empty);setNotice("");}
 async function save(){setBusy(true);setNotice("");try{const r=await fetch("/api/admin/deposit-boost",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({...form,startsAt:form.startsAt?new Date(form.startsAt).toISOString():null,endsAt:form.endsAt?new Date(form.endsAt).toISOString():null})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Unable to save campaign.");setNotice(editing?"Campaign changes saved successfully.":"New campaign created successfully.");reset();await load();}catch(e:any){setNotice(e.message||"Unable to save campaign.");}finally{setBusy(false);}}
 const Field=({label,children,hint}:{label:string;children:any;hint?:string})=><label className="db-field"><span>{label}</span>{children}{hint&&<small>{hint}</small>}</label>;
 return <section className="admin-card db-admin">
  <div className="db-admin-head">
   <div className="db-admin-icon"><Gift size={21}/></div>
   <div className="db-admin-title"><span className="db-eyebrow">CUSTOMER PROMOTIONS</span><h2>Deposit Boost</h2><p>Build and manage percentage bonuses for qualifying deposits and allocation top-ups.</p></div>
   <button className="db-refresh" onClick={load} disabled={loading}><RefreshCw size={14} className={loading?"db-spinning":""}/> Refresh</button>
  </div>
  <div className="db-summary">
   <div><span>Campaigns</span><strong>{items.length}</strong><small>All configured offers</small></div>
   <div><span>Active offers</span><strong>{activeCount}</strong><small>Currently enabled</small></div>
   <div><span>Eligibility</span><strong>Controlled</strong><small>Limits checked at request</small></div>
  </div>
  {notice&&<div className="db-notice" role="status"><CheckCircle2 size={15}/>{notice}</div>}
  <div className="db-editor">
   <div className="db-editor-head"><div><span className="db-eyebrow">{editing?"CAMPAIGN EDITOR":"NEW CAMPAIGN"}</span><h3>{editing?"Update promotion":"Create a promotion"}</h3><p>Set the offer, who can use it and when it is available.</p></div><span className="db-editor-step">{editing?"EDIT":"01 / SETUP"}</span></div>
   <div className="db-form-grid">
    <Field label="Campaign name"><input value={form.name} onChange={e=>set("name",e.target.value)} placeholder="e.g. Welcome Bonus"/></Field>
    <Field label="Customer promo code" hint="Customers enter this code during funding."><div className="db-code-input"><Tag size={16}/><input value={form.code} onChange={e=>set("code",e.target.value.toUpperCase().replace(/\s/g,""))} placeholder="WELCOME10" maxLength={32}/></div></Field>
    <Field label="Bonus percentage"><div className="db-input-suffix"><input type="number" min="0.01" max="100" step="0.01" value={form.bonusPct} onChange={e=>set("bonusPct",e.target.value)}/><span>%</span></div></Field>
    <Field label="Minimum qualifying deposit"><div className="db-input-prefix"><span>₦</span><input type="number" min="0" value={form.minDeposit} onChange={e=>set("minDeposit",e.target.value)}/></div></Field>
    <Field label="Maximum bonus per deposit" hint="Leave blank for no per-deposit cap."><div className="db-input-prefix"><span>₦</span><input type="number" min="1" value={form.maxBonus} onChange={e=>set("maxBonus",e.target.value)}/></div></Field>
    <Field label="Total campaign redemptions" hint="Leave blank for unlimited campaign uses."><input type="number" min="1" step="1" value={form.maxRedemptions} onChange={e=>set("maxRedemptions",e.target.value)}/></Field>
    <Field label="Uses per member"><div className="db-input-suffix"><input type="number" min="1" step="1" value={form.perUserLimit} onChange={e=>set("perUserLimit",e.target.value)}/><span><Users size={14}/></span></div></Field>
    <Field label="Eligible funding"><select value={form.eligibility} onChange={e=>set("eligibility",e.target.value)}><option value="all">New allocations and top-ups</option><option value="new">New allocations only</option><option value="topup">Existing-position top-ups only</option></select></Field>
   </div>
   <div className="db-schedule">
    <div className="db-schedule-title"><CalendarClock size={16}/><div><b>Campaign schedule</b><small>Optional start and end times. Uses your local time zone.</small></div></div>
    <div className="db-form-grid db-schedule-grid">
     <Field label="Starts"><input type="datetime-local" value={form.startsAt} onChange={e=>set("startsAt",e.target.value)}/></Field>
     <Field label="Ends"><input type="datetime-local" value={form.endsAt} onChange={e=>set("endsAt",e.target.value)}/></Field>
    </div>
   </div>
   <div className="db-editor-footer">
    <label className="db-active-toggle"><input type="checkbox" checked={!!form.enabled} onChange={e=>set("enabled",e.target.checked)}/><span className="db-toggle-track"/><span><b>{form.enabled?"Campaign enabled":"Campaign paused"}</b><small>{form.enabled?"Eligible customers can apply this code.":"This code cannot be applied by customers."}</small></span></label>
    <div className="db-editor-actions">{editing&&<button className="db-secondary" onClick={reset} disabled={busy}>Cancel edit</button>}<button className="db-save" onClick={save} disabled={busy}>{busy?<RefreshCw size={15} className="db-spinning"/>:editing?<Save size={15}/>:<Plus size={16}/>} {busy?"Saving…":editing?"Save changes":"Create campaign"}</button></div>
   </div>
  </div>
  <div className="db-register">
   <div className="db-register-head"><div><span className="db-eyebrow">OFFER MANAGEMENT</span><h3>Campaign register</h3></div><span className="db-count">{items.length} {items.length===1?"campaign":"campaigns"}</span></div>
   {loading&&!items.length?<div className="db-empty">Loading campaign register…</div>:items.length?items.map(c=><article className="db-campaign" key={c.id}>
    <div className="db-campaign-mark"><BadgePercent size={19}/></div>
    <div className="db-campaign-main"><div className="db-campaign-title"><b>{c.name}</b><span className={c.enabled?"db-status-active":"db-status-paused"}>{c.enabled?"ACTIVE":"PAUSED"}</span></div><div className="db-campaign-code"><Tag size={12}/>{c.code}</div><div className="db-campaign-meta"><span>{c.bonus_pct}% bonus</span><i/> <span>Min. {money(c.min_deposit)}</span><i/> <span>{c.eligibility==="all"?"New + top-ups":c.eligibility==="new"?"New allocations":"Top-ups"}</span>{c.max_bonus!=null&&<><i/><span>Max. {money(c.max_bonus)}</span></>}</div></div>
    <button className="db-edit" onClick={()=>edit(c)}><PencilLine size={14}/> Edit</button>
   </article>):<div className="db-empty"><Gift size={24}/><b>No campaigns yet</b><span>Create a promotion above to make a code available to customers.</span></div>}
  </div>
  <div className="db-footnote"><ShieldCheckIcon/> Bonus values are locked to each submitted deposit and credited only after payment approval. Editing or pausing a campaign does not change existing pending requests.</div>
 </section>;
}
function ShieldCheckIcon(){return <CheckCircle2 size={14}/>;}
