"use client";

import Link from "next/link";
import {useEffect,useMemo,useState} from "react";
import {Activity,RefreshCw,Search,ShieldCheck,Target,UsersRound,WalletCards,TrendingUp} from "lucide-react";

const money=(n:any)=>`₦${Number(n||0).toLocaleString("en-NG",{maximumFractionDigits:0})}`;
const date=(v:string|null)=>v?new Date(v).toLocaleDateString("en-NG",{day:"numeric",month:"short",year:"numeric"}):"No activity yet";

export default function LeadZpaDesk(){
 const [data,setData]=useState<any>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [search,setSearch]=useState("");

 async function load(){
  setLoading(true);setError("");
  try{
   const r=await fetch("/api/lead-zpa",{cache:"no-store"});
   const j=await r.json();
   if(!r.ok)throw new Error(j.error||"Unable to load your Lead ZPA workspace.");
   setData(j);
  }catch(e){setError(e instanceof Error?e.message:"Unable to load your team.");}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[]);

 const overview=data?.overview||{};
 const team=data?.team||[];
 const filtered=useMemo(()=>team.filter((z:any)=>`${z.name||""} ${z.code||""}`.toLowerCase().includes(search.toLowerCase())),[team,search]);

 if(loading&&!data)return <section className="dashboard-content lead-zpa-page"><div className="lead-zpa-loading"><RefreshCw size={17} className="spin"/> Preparing your team command centre…</div><div className="lead-zpa-kpis">{[1,2,3,4].map(n=><div className="lead-zpa-skeleton" key={n}/>)}</div></section>;

 return <section className="dashboard-content lead-zpa-page">
  <header className="dashboard-header premium-header lead-zpa-header">
   <div><div className="eyebrow-row"><span className="eyebrow">ZYNTH / TEAM OPERATIONS</span><span className="live-dot"><i/> LEAD ZPA</span></div><h1>Team Command Centre</h1><p>Lead the ZPAs assigned to you. Track verified acquisition outcomes, support productivity and maintain high-quality investor communication.</p></div>
   <div className="header-actions"><button className="ghost" onClick={load} disabled={loading}><RefreshCw size={14} className={loading?"spin":""}/> Refresh</button></div>
  </header>
  {error&&<div className="lead-zpa-message" role="alert">{error}</div>}
  <section className="lead-zpa-kpis">
   <div className="lead-zpa-stat"><div className="lead-zpa-stat-top">Assigned team <span className="lead-zpa-stat-icon"><UsersRound size={15}/></span></div><strong>{overview.team_size||0}</strong><small>Active ZPA assignments</small></div>
   <div className="lead-zpa-stat"><div className="lead-zpa-stat-top">Active ZPAs <span className="lead-zpa-stat-icon"><ShieldCheck size={15}/></span></div><strong>{overview.active_zpas||0}</strong><small>Accounts currently active</small></div>
   <div className="lead-zpa-stat"><div className="lead-zpa-stat-top">Qualified investors <span className="lead-zpa-stat-icon"><Target size={15}/></span></div><strong>{overview.qualified_investors||0}</strong><small>Team total for this month</small></div>
   <div className="lead-zpa-stat"><div className="lead-zpa-stat-top">Qualified capital <span className="lead-zpa-stat-icon"><WalletCards size={15}/></span></div><strong>{money(overview.qualified_capital)}</strong><small>Capital from qualified acquisitions</small></div>
  </section>
  <section className="panel lead-zpa-panel">
   <div className="lead-zpa-panel-head"><div><span className="muted">YOUR PERSONAL ZPA PERFORMANCE</span><h2>Individual acquisitions</h2><p>These are your own referral results, separate from the team totals below. They continue to count under your ordinary ZPA identity.</p></div><Target size={18}/></div>
   <div className="lead-zpa-kpis">
    <div className="lead-zpa-stat"><div className="lead-zpa-stat-top">Qualified this month</div><strong>{data?.personal?.qualified_investors||0}</strong><small>Your personal acquisitions</small></div>
    <div className="lead-zpa-stat"><div className="lead-zpa-stat-top">In qualification</div><strong>{data?.personal?.qualifying_investors||0}</strong><small>Your own qualifying investors</small></div>
    <div className="lead-zpa-stat"><div className="lead-zpa-stat-top">Awaiting investment</div><strong>{data?.personal?.awaiting_investment||0}</strong><small>Your attributed registrations</small></div>
    <div className="lead-zpa-stat"><div className="lead-zpa-stat-top">Qualified capital</div><strong>{money(data?.personal?.qualified_capital)}</strong><small>Your personal referral capital</small></div>
   </div>
  </section>
  <section className="lead-zpa-layout">
   <div className="panel lead-zpa-panel">
    <div className="lead-zpa-panel-head"><div><span className="muted">TEAM PULSE</span><h2>Acquisition pipeline</h2><p>Current status of investors acquired by your assigned team. Investor identities and personal records remain private.</p></div><Activity size={18}/></div>
    <div className="health-row"><span>Qualified this month</span><b className="ok">{overview.qualified_investors||0}</b></div>
    <div className="health-row"><span>In qualification period</span><b className="pending">{overview.qualifying_investors||0}</b></div>
    <div className="health-row"><span>Awaiting first investment</span><b>{overview.awaiting_investment||0}</b></div>
    <div className="notice">Only verified first-investment qualification counts toward team performance. Registrations and top-ups are not treated as new qualified investors.</div>
   </div>
   <div className="panel lead-zpa-panel">
    <div className="lead-zpa-panel-head"><div><span className="muted">YOUR APPOINTMENT</span><h2>{data?.profile?.name||"Lead ZPA"}</h2><p>Personal ZPA ID: <b>{data?.profile?.code||"Identity unavailable"}</b></p></div><span className="lead-zpa-icon"><TrendingUp size={18}/></span></div>
    <div className="health-row"><span>Appointed</span><b>{date(data?.profile?.appointed_at)}</b></div>
    <div className="health-row"><span>Assignment model</span><b>Balanced random</b></div>
    <div className="health-row"><span>Team allocation</span><b>Admin-controlled</b></div>
    <div className="notice">Your personal ZPA referral link and earnings remain active alongside this leadership role. There is no separate team-leader recruitment code. ZYNTH assigns new ZPAs to eligible Lead ZPAs with the smallest active teams; you cannot recruit, reject or transfer team members yourself.</div><Link className="text-action" href="/dashboard/zpa">Open my personal ZPA workspace</Link>
   </div>
  </section>
  <section className="panel lead-zpa-panel">
   <div className="lead-zpa-panel-head">
    <div><span className="muted">MY TEAM</span><h2>Assigned ZPAs</h2><p>Performance information is limited to the ZPA's public ZYNTH identity and team-level operating metrics.</p></div>
    <div className="lead-zpa-search-wrap"><input className="lead-zpa-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name or ZPA ID…" aria-label="Search assigned ZPAs"/></div>
   </div>
   <div className="lead-zpa-table">
    <div className="lead-zpa-table-row head"><span>ZPA</span><span>Qualified</span><span>Capital</span><span>Last activity</span></div>
    {filtered.map((z:any)=><div className="lead-zpa-table-row" key={z.id}>
     <div className="lead-zpa-member"><b>{z.name||"Unnamed ZPA"}</b><small>{z.code||"ZPA ID unavailable"} · Assigned {date(z.assigned_at)}</small></div>
     <div><strong>{z.qualified_count||0}</strong><small className="lead-zpa-member">{z.qualifying_count||0} qualifying</small></div>
     <div><strong>{money(z.qualified_capital)}</strong><small className="lead-zpa-member">Qualified capital</small></div>
     <div><span className={"lead-zpa-status "+(z.account_status==="active"?"":"inactive")}><i/>{z.account_status==="active"?"Active":"Inactive"}</span><small className="lead-zpa-member">{date(z.last_activity)}</small></div>
    </div>)}
    {!filtered.length&&<div className="lead-zpa-empty"><UsersRound size={23}/><br/>{team.length?"No team members match this search.":"No ZPAs have been assigned to you yet. New approved ZPAs will be automatically allocated when you are eligible."}</div>}
   </div>
  </section>
  <p className="dashboard-footnote"><ShieldCheck size={13}/> You can view team performance, but cannot access investor personal details, change ZPA attribution, edit earnings or move funds.</p>
 </section>;
}
