"use client";
import {useEffect,useRef,useState} from "react";
import {ArrowUpRight,ChevronDown,Copy,RefreshCw,Share2,Target,UsersRound,WalletCards} from "lucide-react";
import ZpaInsightsPanel from "@/components/zpa-insights-panel";

const money=(n:any)=>`₦${Number(n||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2})}`;

export default function ZpaDesk(){
 const[data,setData]=useState<any>(null),[loading,setLoading]=useState(true),[message,setMessage]=useState("");
 const[clock,setClock]=useState(Date.now()),[serverOffset,setServerOffset]=useState(0);
 const evaluationKeyRef=useRef("");
 async function load(){
  setLoading(true);
  try{const r=await fetch("/api/zpa",{cache:"no-store"});const j=await r.json();if(!r.ok)throw new Error(j.error||"Unable to load ZPA desk.");setData(j);if(j.salary?.server_now)setServerOffset(Date.parse(j.salary.server_now)-Date.now());}
  catch(e){setData({settings:{},code:"",link:"",available:0,qualifying:0,pending:0,capital_incentives_earned:0,qualified_capital:0,acquisitions:[],earnings:[],salary:null});setMessage(e instanceof Error?e.message:"Unable to load ZPA desk.");}
  finally{setLoading(false);}
 }
 useEffect(()=>{load()},[]);
 useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(timer);},[]);
 useEffect(()=>{
  const cycle=data?.salary?.current_cycle;
  if(!cycle?.id||!cycle?.ends_at)return;
  if(Date.parse(cycle.ends_at)-(clock+serverOffset)<=0&&evaluationKeyRef.current!==cycle.id){
   evaluationKeyRef.current=cycle.id;
   void load();
  }
 },[data,clock,serverOffset]);
 async function copy(text:string,label:string){try{await navigator.clipboard.writeText(text);setMessage(label+" copied.");}catch{setMessage("Copy failed. Select the link manually.");}}
 if(loading)return <section className="dashboard-content"><div className="trader-loading"><RefreshCw className="spin" size={18}/><span>Loading your ZPA desk…</span></div></section>;
 const s=data?.settings||{},salary=data?.salary||{},cycle=salary.current_cycle||null;
 const remainingMs=cycle?Math.max(0,Date.parse(cycle.ends_at)-(clock+serverOffset)):0;
 const remainingDays=Math.floor(remainingMs/86400000),remainingHours=Math.floor((remainingMs%86400000)/3600000),remainingMinutes=Math.floor((remainingMs%3600000)/60000),remainingSeconds=Math.floor((remainingMs%60000)/1000);
 const salaryEarned=(salary.history||[]).filter((x:any)=>x.status==="paid").reduce((sum:number,x:any)=>sum+Number(x.credited_amount||0),0);
 const commissionEarned=Number(data?.capital_incentives_earned||0);
 const earned=commissionEarned+salaryEarned;
 const pendingTotal=Number(data?.qualifying||0)+Number(data?.pending||0);
 return <section className="dashboard-content">
  <header className="dashboard-header premium-header"><div><div className="eyebrow-row"><span className="eyebrow">ZYNTH / ZPA</span><span className="live-dot"><i/> PARTNER NETWORK</span></div><h1>ZPA Desk</h1><p>Your ZPA identity is permanent. Use your unique acquisition link to bring new first-time investors to ZYNTH.</p></div><div className="header-actions"><a className="fund-btn secondary-dark" href="/dashboard/withdraw"><WalletCards size={15}/> Withdraw earnings <ArrowUpRight size={14}/></a><button className="ghost" onClick={load}><RefreshCw size={15}/> Refresh</button></div></header>
  <ZpaInsightsPanel finance={{available:data?.available,qualifying:data?.qualifying,pending:data?.pending,qualifiedCapital:data?.qualified_capital,capitalRate:s.capital_incentive_rate,minimumInvestment:s.minimum_qualifying_investment,capitalEarned:commissionEarned,salaryEarned}}/>
  {message&&<div className="admin-notice">{message}</div>}{data?.enabled===false&&<div className="admin-notice">The ZPA programme is paused for new referral-code claims. Existing attributed investors and earned incentives continue to be processed.</div>}
<details className="zpa-desk-fold"><summary><span className="zpa-desk-fold-copy"><b>Your team leader</b><small>View your current Lead ZPA assignment and team contact details.</small></span><ChevronDown size={16}/></summary><div className="zpa-desk-fold-body">  <section className="panel zpa-lead-card">
   <div className="zpa-lead-avatar"><UsersRound size={19}/></div>
   <div className="zpa-lead-copy"><span className="muted">YOUR TEAM LEADER</span>
    {data.lead?<><h2>{data.lead.name||"Lead ZPA"}</h2><p>Lead ZPA ID <b>{data.lead.code||"Identity unavailable"}</b></p><small>Assigned {data.lead.assigned_at?new Date(data.lead.assigned_at).toLocaleDateString("en-NG"):"recently"} · Official ZYNTH team assignment</small></>:<><h2>Awaiting team assignment</h2><p>ZYNTH will automatically assign an eligible Lead ZPA when one is available.</p><small>Your investor acquisition link and ZPA earnings continue to work normally.</small></>}
   </div>
   <span className={data.lead?"lead-zpa-pill":"lead-zpa-pill pending"}>{data.lead?"Assigned":"Pending"}</span>
  </section></div></details>

<details className="zpa-desk-fold"><summary><span className="zpa-desk-fold-copy"><b>Commission transparency</b><small>Your earned, pending, available and paid ZPA incentive totals.</small></span><ChevronDown size={16}/></summary><div className="zpa-desk-fold-body"><section className="panel zpa-commission-summary"><div className="panel-head"><div><span className="muted">COMMISSION TRANSPARENCY</span><h2>Your commission ledger</h2><p>Earned incentives are separate from qualified capital. Paid totals include settled ZPA withdrawals only.</p></div><WalletCards size={18}/></div><div className="admin-kpis"><div className="admin-kpi"><small>Total earned</small><b>{money(earned)}</b></div><div className="admin-kpi"><small>Pending / qualifying / withheld</small><b>{money(pendingTotal)}</b></div><div className="admin-kpi"><small>Available to withdraw</small><b>{money(data?.available)}</b></div><div className="admin-kpi"><small>Paid out</small><b>{money(data?.total_paid)}</b></div></div></section></div></details><details className="zpa-desk-fold"><summary><span className="zpa-desk-fold-copy"><b>ZPA identity & referral link</b><small>Your permanent ZPA ID and shareable acquisition link.</small></span><ChevronDown size={16}/></summary><div className="zpa-desk-fold-body"><section className="panel zpa-identity-card"><div className="zpa-identity-main"><div><span className="muted">YOUR ZPA ID</span><h2>{data.code||"Generating…"}</h2><p>This public acquisition identity is unique to you and remains reserved for your ZPA history.</p></div><button className="details" onClick={()=>copy(data.code||"","ZPA ID")}><Copy size={14}/> Copy ID</button></div><div className="zpa-link-row"><div><span className="muted">YOUR ZPA LINK</span><strong>{typeof window!=="undefined"?window.location.origin+data.link:data.link}</strong><small>Share this link instead of your ordinary referral link. New accounts attributed through it enter the ZPA acquisition flow.</small></div><div className="zpa-link-actions"><button className="details" onClick={()=>copy((typeof window!=="undefined"?window.location.origin:"")+data.link,"ZPA link")}><Copy size={14}/> Copy Link</button><button className="details" onClick={()=>{const url=(typeof window!=="undefined"?window.location.origin:"")+data.link;if(navigator.share)navigator.share({title:"Join ZYNTH",url});else copy(url,"ZPA link")}}><Share2 size={14}/> Share</button></div></div></section></div></details>
  <details className="zpa-desk-fold"><summary><span className="zpa-desk-fold-copy"><b>30-day salary progress</b><small>Your live qualified-investor target, retention requirement and next evaluation.</small></span><ChevronDown size={16}/></summary><div className="zpa-desk-fold-body">
  {cycle?<section className="panel portfolio-panel">
   <div className="panel-head"><div><span className="muted">SALARY CYCLE #{cycle.cycle_number}</span><h2>{money(cycle.salary_amount)}</h2></div><span className="admin-count">{cycle.salary_enabled?"Active rules":"Disabled"}</span></div>
   <div className="health-row"><span>Qualified investors</span><b>{Number(cycle.qualified_investors||0)} / {Number(cycle.required_qualified_investors||0)}</b></div>
   <div className="health-row"><span>Retention rate</span><b>{Number(cycle.retention_rate||0).toFixed(2)}% / {Number(cycle.minimum_retention_rate||0).toFixed(2)}%</b></div>
   <div className="health-row"><span>Retained qualified investors</span><b>{Number(cycle.retained_investors||0)} / {Number(cycle.qualified_investors||0)}</b></div>
   <div className="health-row"><span>Next salary evaluation</span><b>{new Date(cycle.ends_at).toLocaleString("en-NG",{dateStyle:"medium",timeStyle:"short"})}</b></div>
   <div className="notice">{cycle.salary_enabled?"Server-synced countdown: "+remainingDays+"d "+String(remainingHours).padStart(2,"0")+"h "+String(remainingMinutes).padStart(2,"0")+"m "+String(remainingSeconds).padStart(2,"0")+"s. When it reaches zero, ZYNTH requests the server-side evaluation.":"The salary programme is currently disabled. No salary will be paid for this cycle."}</div>
  </section>:<div className="admin-notice">Your salary cycle is not currently available. Refresh the dashboard or contact an administrator.</div>}
  <section className="panel"><div className="panel-head"><div><span className="muted">SALARY CYCLE HISTORY</span><h2>Previous evaluations</h2></div><WalletCards size={18}/></div>
   <div className="admin-table">{(salary.history||[]).map((h:any)=><div className="admin-row" key={h.id}><div className="admin-person"><span className="avatar"><WalletCards size={14}/></span><span><b>Cycle #{h.cycle_number}</b><small>{new Date(h.starts_at).toLocaleDateString("en-NG")} – {new Date(h.ends_at).toLocaleDateString("en-NG")} · {Number(h.qualified_investors||0)} qualified · {Number(h.retention_rate||0).toFixed(2)}% retained</small></span></div><span>{money(h.credited_amount)}</span><strong>{String(h.status||"scheduled").replaceAll("_"," ")}</strong></div>)}{!(salary.history||[]).length&&<div className="admin-empty"><WalletCards size={22}/><p>No completed salary cycles yet.</p></div>}</div>
  </section>
 </div></details>
<details className="zpa-desk-fold"><summary><span className="zpa-desk-fold-copy"><b>Your investors</b><small>Review the acquisition pipeline and first-investment status for your referrals.</small></span><ChevronDown size={16}/></summary><div className="zpa-desk-fold-body">  <section className="panel"><div className="panel-head"><div><span className="muted">ACQUISITION HISTORY</span><h2>Your investors</h2></div><UsersRound size={18}/></div><div className="admin-table">{(data.acquisitions||[]).map((a:any)=><div className="admin-row" key={a.id}><div className="admin-person"><span className="avatar"><UsersRound size={14}/></span><span><b>{a.investor_name}</b><small>{a.status==="qualifying"?"Qualifying · due "+new Date(a.qualification_due_at).toLocaleDateString("en-NG"):a.status}</small></span></div><span>{a.first_investment_amount?money(a.first_investment_amount):"Awaiting investment"}</span><strong>{a.status}</strong></div>)}{!(data.acquisitions||[]).length&&<div className="admin-empty"><UsersRound size={22}/><p>No acquisitions yet.</p></div>}</div></section></div></details>
<details className="zpa-desk-fold"><summary><span className="zpa-desk-fold-copy"><b>Earnings transaction history</b><small>Review first-investment commissions and 30-day salary payments.</small></span><ChevronDown size={16}/></summary><div className="zpa-desk-fold-body">  <section className="panel"><div className="panel-head"><div><span className="muted">COMMISSION LEDGER</span><h2>Incentive transaction history</h2></div><WalletCards size={18}/></div><div className="admin-table">{(data.earnings||[]).map((e:any)=><div className="admin-row" key={e.id}><div className="admin-person"><span className="avatar">{e.earning_type==="salary"?<WalletCards size={14}/>:<Target size={14}/>}</span><span><b>{e.earning_type==="salary"?"30-day salary":e.earning_type==="capital_incentive"?"5% first-investment commission":"Legacy historical reward"}</b><small>{e.status.replaceAll("_"," ")}{e.earning_type==="capital_incentive"&&e.rate?" · "+Number(e.rate).toFixed(2)+"% of "+money(e.qualifying_amount):""}</small></span></div><span>{money(e.amount)}</span><strong>{e.status}</strong></div>)}{!(data.earnings||[]).length&&<div className="admin-empty"><WalletCards size={22}/><p>No incentive records yet.</p></div>}</div></section></div></details>
 
  <style jsx global>{`
   .zpa-desk-fold{overflow:hidden;border:1px solid #292a28;border-radius:13px;background:#101210;color:#eee9df}
   .zpa-desk-fold>summary{display:flex;align-items:center;gap:12px;min-height:66px;padding:13px 16px;cursor:pointer;list-style:none}
   .zpa-desk-fold>summary::-webkit-details-marker{display:none}
   .zpa-desk-fold>summary>svg{margin-left:auto;flex:0 0 auto;color:#958b78;transition:transform .18s}
   .zpa-desk-fold[open]>summary>svg{transform:rotate(180deg)}
   .zpa-desk-fold-copy{display:grid;gap:4px;min-width:0}
   .zpa-desk-fold-copy b{color:#eee9df;font-size:12px;font-weight:750}
   .zpa-desk-fold-copy small{color:#8b887f;font-size:10px;line-height:1.5}
   .zpa-desk-fold-body{display:grid;gap:12px;padding:0 14px 14px;border-top:1px solid #242621}
   .zpa-desk-fold-body>.panel,.zpa-desk-fold-body>.dashboard-grid{margin-top:12px}
   .zpa-desk-fold-body>.dashboard-grid{margin-bottom:0}
   @media(max-width:600px){.zpa-desk-fold>summary{min-height:60px;padding:11px 12px}.zpa-desk-fold-body{padding:0 9px 10px}}
   @media(prefers-reduced-motion:reduce){.zpa-desk-fold>summary>svg{transition:none}}
  `}</style>

 </section>
}
