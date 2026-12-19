"use client";

import Link from "next/link";
import {useEffect,useMemo,useState} from "react";
import {Activity,CalendarDays,CheckCircle2,ChevronDown,Clock3,RefreshCw,Search,ShieldCheck,Target,UsersRound,WalletCards,TrendingUp} from "lucide-react";
import ZpaInsightsPanel from "@/components/zpa-insights-panel";

const money=(n:any)=>`₦${Number(n||0).toLocaleString("en-NG",{maximumFractionDigits:0})}`;
const count=(n:any)=>Number(n||0).toLocaleString("en-NG");
const date=(v:string|null)=>v?new Date(v).toLocaleDateString("en-NG",{day:"numeric",month:"short",year:"numeric",timeZone:"Africa/Lagos"}):"No activity yet";

function Stat({label,value,detail,icon:Icon}:{label:string;value:string;detail:string;icon:any}){
 return <div className="lead-zpa-stat"><div className="lead-zpa-stat-top">{label}<span className="lead-zpa-stat-icon"><Icon size={15}/></span></div><strong>{value}</strong><small>{detail}</small></div>;
}

export default function LeadZpaDesk(){
 const [data,setData]=useState<any>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [search,setSearch]=useState("");
 const [updatedAt,setUpdatedAt]=useState<string|null>(null);

 async function load(){
  setLoading(true);setError("");
  try{
   const r=await fetch("/api/lead-zpa",{cache:"no-store"});
   const j=await r.json();
   if(!r.ok)throw new Error(j.error||"Unable to load your Lead ZPA workspace.");
   setData(j);setUpdatedAt(new Date().toISOString());
  }catch(e){setError(e instanceof Error?e.message:"Unable to load your team.");}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[]);

 const overview=data?.overview||{};
 const personal=data?.personal||{};
 const team=data?.team||[];
 const filtered=useMemo(()=>team.filter((z:any)=>`${z.name||""} ${z.code||""}`.toLowerCase().includes(search.trim().toLowerCase())),[team,search]);
 const cycleLabel=data?.cycle_month?new Date(`${data.cycle_month}T12:00:00`).toLocaleDateString("en-NG",{month:"long",year:"numeric",timeZone:"Africa/Lagos"}):"Current reporting month";

 if(loading&&!data)return <section className="dashboard-content lead-zpa-page"><div className="lead-zpa-loading"><RefreshCw size={17} className="spin"/> Preparing your team command centre…</div><div className="lead-zpa-kpis">{[1,2,3,4].map(n=><div className="lead-zpa-skeleton" key={n}/>)}</div></section>;

 return <section className="dashboard-content lead-zpa-page">
  <header className="dashboard-header premium-header lead-zpa-header">
   <div><div className="eyebrow-row"><span className="eyebrow">ZYNTH / TEAM OPERATIONS</span><span className="live-dot"><i/> LEAD ZPA</span></div><h1>Team Command Centre</h1><p>Your team performance, investor pipeline and personal referral results — in one place.</p><div className="lead-zpa-refresh-meta"><CalendarDays size={13}/> Reporting period: <b>{cycleLabel}</b><span>·</span><span>All-time figures are labelled separately</span></div></div>
   <div className="header-actions"><button className="ghost" onClick={load} disabled={loading}><RefreshCw size={14} className={loading?"spin":""}/> {loading?"Refreshing…":"Refresh data"}</button></div>
  </header>
  {error&&<div className="lead-zpa-message" role="alert">{error}<button className="lead-zpa-action secondary" onClick={load} disabled={loading}>Try again</button></div>}
  <ZpaInsightsPanel/>

<details className="zpa-desk-fold"><summary><span className="zpa-desk-fold-copy"><b>Combined team performance</b><small>Team size, qualified investors, pipeline and qualified capital across your attributed team.</small></span><ChevronDown size={16}/></summary><div className="zpa-desk-fold-body">  <section className="lead-zpa-panel">
   <div className="lead-zpa-panel-head"><div><span className="muted">COMBINED TEAM PERFORMANCE</span><h2>Your team's results</h2><p>Includes your personal referrals and every acquisition attributed to you when it happened, including ZPAs who may since have moved teams.</p></div><span className="lead-zpa-icon"><UsersRound size={18}/></span></div>
   <div className="lead-zpa-kpis">
    <Stat label="Active assigned ZPAs" value={count(overview.team_size)} detail="Current valid team assignments" icon={UsersRound}/>
    <Stat label="Qualified this month" value={count(overview.qualified_investors)} detail={cycleLabel} icon={Target}/>
    <Stat label="Qualified all-time" value={count(overview.all_time_qualified_investors)} detail="All qualification cycles" icon={CheckCircle2}/>
    <Stat label="In qualification" value={count(overview.qualifying_investors)} detail="Currently in qualification period" icon={Activity}/>
    <Stat label="Awaiting investment" value={count(overview.awaiting_investment)} detail="No qualifying first investment yet" icon={Clock3}/>
    <Stat label="Qualified capital" value={money(overview.qualified_capital)} detail="All-time qualified first investments" icon={WalletCards}/>
   </div>
   <div className="lead-zpa-scope-note"><ShieldCheck size={14}/> Personal referrals are included in these combined totals. Capital is not earnings or commission.</div>
  </section></div></details>

<details className="zpa-desk-fold"><summary><span className="zpa-desk-fold-copy"><b>Your personal ZPA performance</b><small>Your own referrals and personal qualified capital, shown separately from team totals.</small></span><ChevronDown size={16}/></summary><div className="zpa-desk-fold-body">  <section className="panel lead-zpa-panel">
   <div className="lead-zpa-panel-head"><div><span className="muted">PERSONAL ZPA PERFORMANCE</span><h2>Your own referrals</h2><p>Shown separately for transparency; these figures are already included in combined team performance above.</p></div><Target size={18}/></div>
   <div className="lead-zpa-kpis">
    <Stat label="Qualified this month" value={count(personal.qualified_investors)} detail="Your personal referrals" icon={Target}/>
    <Stat label="Qualified all-time" value={count(personal.all_time_qualified_investors)} detail="All qualification cycles" icon={CheckCircle2}/>
    <Stat label="In qualification" value={count(personal.qualifying_investors)} detail="Your current pipeline" icon={Activity}/>
    <Stat label="Awaiting investment" value={count(personal.awaiting_investment)} detail="Your attributed registrations" icon={Clock3}/>
    <Stat label="Qualified capital" value={money(personal.qualified_capital)} detail="All-time personal qualified capital" icon={WalletCards}/>
   </div>
  </section></div></details>

<details className="zpa-desk-fold"><summary><span className="zpa-desk-fold-copy"><b>Team pipeline & appointment</b><small>Acquisition stages, your Lead ZPA appointment and team operating boundaries.</small></span><ChevronDown size={16}/></summary><div className="zpa-desk-fold-body">  <section className="lead-zpa-layout">
   <div className="panel lead-zpa-panel">
    <div className="lead-zpa-panel-head"><div><span className="muted">TEAM PIPELINE</span><h2>Acquisition stages</h2><p>Current status across acquisitions historically attributed to your Lead ZPA team.</p></div><Activity size={18}/></div>
    <div className="health-row"><span>Qualified this month</span><b className="ok">{count(overview.qualified_investors)}</b></div>
    <div className="health-row"><span>Qualified all-time</span><b>{count(overview.all_time_qualified_investors)}</b></div>
    <div className="health-row"><span>Currently qualifying</span><b className="pending">{count(overview.qualifying_investors)}</b></div>
    <div className="health-row"><span>Awaiting first investment</span><b>{count(overview.awaiting_investment)}</b></div>
    <div className="notice">Counts represent each acquisition's current status. Qualified capital includes only acquisitions currently marked qualified; it excludes pending and qualifying amounts.</div>
   </div>
   <div className="panel lead-zpa-panel">
    <div className="lead-zpa-panel-head"><div><span className="muted">YOUR APPOINTMENT</span><h2>{data?.profile?.name||"Lead ZPA"}</h2><p>Personal ZPA ID: <b>{data?.profile?.code||"Identity unavailable"}</b></p></div><span className="lead-zpa-icon"><TrendingUp size={18}/></span></div>
    <div className="health-row"><span>Appointed</span><b>{date(data?.profile?.appointed_at||null)}</b></div>
    <div className="health-row"><span>Assignment model</span><b>Balanced allocation</b></div>
    <div className="health-row"><span>Team allocation</span><b>Admin-controlled</b></div>
    <div className="notice">Your personal ZPA referral identity and earnings remain separate from team administration. Team figures do not grant access to investor personal details, attribution changes or fund controls.</div>
    <Link className="text-action" href="/dashboard/zpa">Open my personal ZPA workspace</Link>
   </div>
  </section></div></details>

<details className="zpa-desk-fold"><summary><span className="zpa-desk-fold-copy"><b>Your assigned ZPAs</b><small>Search and expand your active team directory and performance summaries.</small></span><ChevronDown size={16}/></summary><div className="zpa-desk-fold-body">  <section className="panel lead-zpa-panel">
   <div className="lead-zpa-panel-head"><div><span className="muted">CURRENT ASSIGNMENTS</span><h2>Your assigned ZPAs</h2><p>Only active accounts with a valid active ZPA role and current assignment are included.</p></div><div className="lead-zpa-search-wrap"><Search size={15}/><input className="lead-zpa-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name or ZPA ID…" aria-label="Search assigned ZPAs"/></div></div>
   <div className="lead-zpa-table">
    <div className="lead-zpa-table-row head"><span>ZPA</span><span>Acquisition pipeline</span><span>Qualified capital</span><span>Last activity</span></div>
    {filtered.map((z:any)=><div className="lead-zpa-table-row" key={z.id}>
     <div className="lead-zpa-member"><b>{z.name||"Unnamed ZPA"}</b><small>{z.code||"ZPA ID unavailable"} · Assigned {date(z.assigned_at)}</small></div>
     <div className="lead-zpa-team-pipeline"><strong>{count(z.qualified_count)} qualified this month</strong><small>{count(z.all_time_qualified_count)} qualified all-time · {count(z.qualifying_count)} qualifying · {count(z.awaiting_investment_count)} awaiting investment</small></div>
     <div><strong>{money(z.qualified_capital)}</strong><small className="lead-zpa-member">All-time qualified capital</small></div>
     <div><span className={"lead-zpa-status "+(z.account_status==="active"?"":"inactive")}><i/>{z.account_status==="active"?"Active":"Inactive"}</span><small className="lead-zpa-member">{date(z.last_activity)}</small></div>
    </div>)}
    {!filtered.length&&<div className="lead-zpa-empty"><UsersRound size={23}/><br/>{team.length?"No team members match this search.":"No active ZPAs are currently assigned to you."}</div>}
   </div>
  </section></div></details>
  <p className="dashboard-footnote"><ShieldCheck size={13}/> You can view team-level performance, but cannot access investor personal records, change attribution, edit earnings or move funds.</p>
  <p className="dashboard-footnote">Updated {updatedAt?new Date(updatedAt).toLocaleTimeString("en-NG",{hour:"2-digit",minute:"2-digit",timeZone:"Africa/Lagos"}):"—"} · All times use the ZYNTH reporting timezone.</p>
 
  <style jsx global>{`
   .lead-zpa-fold{overflow:hidden;border:1px solid #292a28;border-radius:13px;background:#101210;color:#eee9df}
   .lead-zpa-fold>summary{display:flex;align-items:center;gap:12px;min-height:66px;padding:13px 16px;cursor:pointer;list-style:none}
   .lead-zpa-fold>summary::-webkit-details-marker{display:none}
   .lead-zpa-fold>summary>svg{margin-left:auto;flex:0 0 auto;color:#958b78;transition:transform .18s}
   .lead-zpa-fold[open]>summary>svg{transform:rotate(180deg)}
   .lead-zpa-fold-copy{display:grid;gap:4px;min-width:0}
   .lead-zpa-fold-copy b{color:#eee9df;font-size:12px;font-weight:750}
   .lead-zpa-fold-copy small{color:#8b887f;font-size:10px;line-height:1.5}
   .lead-zpa-fold-body{display:grid;gap:12px;padding:0 14px 14px;border-top:1px solid #242621}
   .lead-zpa-fold-body>.lead-zpa-panel,.lead-zpa-fold-body>.panel,.lead-zpa-fold-body>.lead-zpa-layout{margin-top:12px}
   @media(max-width:600px){.lead-zpa-fold>summary{min-height:60px;padding:11px 12px}.lead-zpa-fold-body{padding:0 9px 10px}}
   @media(prefers-reduced-motion:reduce){.lead-zpa-fold>summary>svg{transition:none}}
  `}</style>

 </section>;
}
