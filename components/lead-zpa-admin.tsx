"use client";

import {useEffect,useState} from "react";
import {BadgeCheck,RefreshCw,ShieldCheck,UsersRound,UserPlus,UserMinus,ArrowRightLeft,Activity,Target} from "lucide-react";

const money=(n:any)=>`₦${Number(n||0).toLocaleString("en-NG",{maximumFractionDigits:0})}`;
const date=(v:string|null)=>v?new Date(v).toLocaleDateString("en-NG",{day:"numeric",month:"short",year:"numeric"}):"—";

export default function LeadZpaAdmin({refreshKey=0}:{refreshKey?:number}){
 const [data,setData]=useState<any>(null);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [message,setMessage]=useState("");
 const [selectedZpa,setSelectedZpa]=useState("");
 const [leadChoices,setLeadChoices]=useState<Record<string,string>>({});

 async function load(){
  setLoading(true);
  try{
   const r=await fetch("/api/admin/lead-zpa",{cache:"no-store"});
   const j=await r.json();
   if(!r.ok)throw new Error(j.error||"Unable to load Lead ZPA management.");
   setData(j);
  }catch(e){
   setMessage(e instanceof Error?e.message:"Unable to load Lead ZPA management.");
  }finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[refreshKey]);

 async function mutate(action:string,payload:Record<string,any>={}){
  setBusy(action+(payload.user_id||payload.zpa_id||""));
  setMessage("");
  try{
   const r=await fetch("/api/admin/lead-zpa",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action,...payload})});
   const j=await r.json();
   if(!r.ok)throw new Error(j.error||"The Lead ZPA action could not be completed.");
   setMessage(action==="appoint"?"Lead ZPA appointed. Existing ZPA identity and investor attribution were preserved.":action==="revoke"?"Lead ZPA role removed. Their ordinary ZPA role and personal referral identity remain active; their assigned team has been redistributed.":"ZPA assignment updated and audited.");
   await load();
  }catch(e){setMessage(e instanceof Error?e.message:"Action failed.");}
  finally{setBusy("");}
 }

 if(loading&&!data)return <section className="admin-card lead-zpa-panel"><div className="lead-zpa-loading"><RefreshCw size={16} className="spin"/> Loading Lead ZPA command centre…</div><div className="lead-zpa-skeleton"/></section>;
 const overview=data?.overview||{};
 const leads=data?.leads||[];
 const zpas=data?.zpas||[];
 const ordinaryZpas=zpas.filter((z:any)=>!leads.some((l:any)=>l.id===z.id));
 const eligible=ordinaryZpas.filter((z:any)=>z.account_status==="active");
 return <section className="admin-card lead-zpa-panel">
  <div className="lead-zpa-panel-head">
   <div><span className="muted">TEAM LEADERSHIP</span><h2>Lead ZPA command centre</h2><p>Promote existing ZPAs, monitor team allocation and manually reassign only when necessary. A Lead ZPA keeps their personal ZPA referral link, code and earnings; there is no separate team-leader recruitment code.</p></div>
   <span className="lead-zpa-icon"><UsersRound size={18}/></span>
  </div>
  <div className="lead-zpa-kpis">
   <div className="lead-zpa-stat"><div className="lead-zpa-stat-top">Active Lead ZPAs <span className="lead-zpa-stat-icon"><ShieldCheck size={15}/></span></div><strong>{overview.lead_count||0}</strong><small>Admin-appointed team leaders</small></div>
   <div className="lead-zpa-stat"><div className="lead-zpa-stat-top">Assigned ZPAs <span className="lead-zpa-stat-icon"><UsersRound size={15}/></span></div><strong>{overview.assigned_zpas||0}</strong><small>Currently attached to a Lead ZPA</small></div>
   <div className="lead-zpa-stat"><div className="lead-zpa-stat-top">Awaiting assignment <span className="lead-zpa-stat-icon"><Activity size={15}/></span></div><strong>{overview.unassigned_zpas||0}</strong><small>Waiting for an eligible team leader</small></div>
   <div className="lead-zpa-stat"><div className="lead-zpa-stat-top">Qualified investors <span className="lead-zpa-stat-icon"><Target size={15}/></span></div><strong>{overview.qualified_investors||0}</strong><small>Acquisitions attributed to Lead ZPAs this month</small></div>
  </div>
  <div className="lead-zpa-layout">
   <div className="panel lead-zpa-panel">
    <div className="lead-zpa-panel-head"><div><span className="muted">APPOINTMENT</span><h2>Promote an existing ZPA</h2><p>Appointment adds the Lead ZPA role without removing the person's existing ZPA role, ID, acquisition link or earnings history.</p></div><UserPlus size={18}/></div>
    <select className="lead-zpa-select" value={selectedZpa} onChange={e=>setSelectedZpa(e.target.value)} aria-label="Choose an existing ZPA to promote">
     <option value="">Select an active ZPA</option>
     {eligible.map((z:any)=><option key={z.id} value={z.id}>{z.name||"Unnamed ZPA"} · {z.code||"ZPA ID pending"}</option>)}
    </select>
    <button className="lead-zpa-action" style={{marginTop:10,width:"100%"}} disabled={!selectedZpa||!!busy} onClick={()=>mutate("appoint",{user_id:selectedZpa})}><UserPlus size={14}/>{busy.startsWith("appoint")?"Appointing…":"Appoint as Lead ZPA"}</button>
    <div className="notice">Assignment is workload-balanced random: new ZPAs go to an eligible Lead ZPA with the smallest active team; ties are random. Admin can override the result.</div>
   </div>
   <div className="panel lead-zpa-panel">
    <div className="lead-zpa-panel-head"><div><span className="muted">LEADERSHIP ROSTER</span><h2>Current Lead ZPAs</h2><p>Team size and verified acquisition outcomes. Private investor records are not exposed here.</p></div><BadgeCheck size={18}/></div>
    <div className="lead-zpa-roster">
     {leads.map((l:any)=><div className="lead-zpa-roster-card" key={l.id}>
      <div>
       <div className="lead-zpa-person"><span className="avatar"><UsersRound size={14}/></span><span><b>{l.name||"Lead ZPA"}</b><small>Personal ZPA ID: {l.code||"Pending"} · Lead ZPA · {l.account_status}</small></span></div>
       <div className="lead-zpa-roster-metrics"><span>Assigned ZPAs<b>{l.team_size||0}</b></span><span>Combined qualified this month<b>{l.qualified_count||0}</b></span><span>Currently qualifying<b>{l.qualifying_count||0}</b></span><span>Awaiting investment<b>{l.awaiting_investment_count||0}</b></span><span>Personal qualified (all time)<b>{l.personal_all_time_qualified_count||0}</b></span><span>Combined all-time qualified<b>{l.all_time_qualified_count||0}</b></span><span>Combined qualified capital<b>{money(l.qualified_capital)}</b></span><span>Appointed<b>{date(l.appointed_at)}</b></span></div>
      </div>
      <button className="lead-zpa-action danger" disabled={!!busy} onClick={()=>{if(window.confirm("Remove this Lead ZPA role? Their team will be reassigned automatically. Their ordinary ZPA identity and earnings will remain intact."))mutate("revoke",{user_id:l.id})}}><UserMinus size={13}/> Remove Lead</button>
     </div>)}
     {!leads.length&&<div className="lead-zpa-empty"><UsersRound size={22}/><br/>No Lead ZPAs appointed yet. Promote an existing ZPA to activate the team structure.</div>}
    </div>
   </div>
  </div>
  <div className="lead-zpa-panel-head" style={{marginTop:22}}><div><span className="muted">TEAM ALLOCATION</span><h2>ZPA assignment directory</h2><p>Every active non-leader ZPA has one Lead ZPA at a time, or remains unassigned until a leader is available. A Lead ZPA remains an active personal ZPA but is not placed beneath another team leader.</p></div><button className="lead-zpa-action secondary" onClick={load} disabled={!!busy}><RefreshCw size={13}/> Refresh</button></div>
  <div className="lead-zpa-table">
   <div className="lead-zpa-table-row head"><span>ZPA</span><span>Performance</span><span>Current leader</span><span>Admin override</span></div>
   {ordinaryZpas.map((z:any)=><div className="lead-zpa-table-row" key={z.id}>
    <div className="lead-zpa-member"><b>{z.name||"Unnamed ZPA"}</b><small>{z.code||"ZPA ID pending"} · {z.account_status}</small></div>
    <div><strong>{z.qualified_count||0} qualified</strong><small className="lead-zpa-member">{money(z.qualified_capital)} capital</small></div>
    <div>{z.lead_name?<><b style={{fontSize:10}}>{z.lead_name}</b><small className="lead-zpa-member">{date(z.assigned_at)}</small></>:<span className="lead-zpa-status inactive"><i/> Unassigned</span>}</div>
    <div style={{display:"flex",gap:6,minWidth:0}}>
     <select className="lead-zpa-select" value={leadChoices[z.id]??z.lead_zpa_id??""} onChange={e=>setLeadChoices(v=>({...v,[z.id]:e.target.value}))} aria-label={`Choose Lead ZPA for ${z.name||"ZPA"}`}>
      <option value="">Choose leader</option>
      {leads.filter((l:any)=>l.account_status==="active").map((l:any)=><option key={l.id} value={l.id}>{l.name}</option>)}
     </select>
     <button className="lead-zpa-action secondary" disabled={!!busy||!leadChoices[z.id]||leadChoices[z.id]===z.lead_zpa_id||z.account_status!=="active"} onClick={()=>{if(window.confirm("Reassign this ZPA to the selected Lead ZPA? This will be recorded in the audit log."))mutate("reassign",{zpa_id:z.id,lead_zpa_id:leadChoices[z.id]})}}><ArrowRightLeft size={13}/></button>
    </div>
   </div>)}
   {!zpas.length&&<div className="lead-zpa-empty">No active ZPA accounts are available yet.</div>}
  </div>
  {message&&<div className="lead-zpa-message" role="status">{message}</div>}
 </section>;
}
