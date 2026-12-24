"use client";
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {ArrowLeft,CheckCircle2,FileCheck2,RefreshCw,ShieldCheck} from "lucide-react";
const money=(n:any)=>"₦"+Number(n||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
export default function TraderPortfolioPage(){
 const[data,setData]=useState<any>({strategies:[],reports:[]});
 const[selected,setSelected]=useState("");
 const[openingBalance,setOpeningBalance]=useState("");
 const[deposit,setDeposit]=useState("0");
 const[withdrawal,setWithdrawal]=useState("0");
 const[realized,setRealized]=useState("0");
 const[unrealized,setUnrealized]=useState("0");
 const[note,setNote]=useState("");
 const[loading,setLoading]=useState(true);
 const[busy,setBusy]=useState(false);
 const[message,setMessage]=useState("");
 async function load(){
  setLoading(true);const r=await fetch("/api/trader/overview",{cache:"no-store"});const j=await r.json();
  if(r.ok){setData(j);setSelected(x=>x||j.strategies?.find((s:any)=>s.status==="active")?.id||"");}
  else setMessage(j.error||"Unable to load portfolio operations.");
  setLoading(false);
 }
 useEffect(()=>{load()},[]);
 useEffect(()=>{setOpeningBalance("")},[selected]);
 const strategy=data.strategies.find((x:any)=>x.id===selected);
 const reports=useMemo(()=>data.reports.filter((r:any)=>r.strategy_id===selected&&r.status==="confirmed").sort((a:any,b:any)=>new Date(b.report_cycle_date||b.report_date).getTime()-new Date(a.report_cycle_date||a.report_date).getTime()),[data.reports,selected]);
 const prior=reports[0];
 const pendingReport=data.reports.find((r:any)=>r.strategy_id===selected&&r.status==="pending");
 const recordedOpening=prior?Number(prior.closing_balance||0):Number(strategy?.current_reported_balance||0);
 const needsOpeningBalance=Boolean(strategy)&&recordedOpening<=0&&!pendingReport;
 const opening=pendingReport&&!prior?Number(pendingReport.opening_balance||0):needsOpeningBalance?Number(openingBalance||0):recordedOpening;
 const priorUnrealized=Number(prior?.unrealized_pnl||0);
 const pnl=Number(realized||0)+Number(unrealized||0)-priorUnrealized;
 const closing=pendingReport&&!prior?Number(pendingReport.closing_balance||0):opening+Number(deposit||0)-Number(withdrawal||0)+pnl;
 async function submit(){
  if(!strategy||busy)return;
  if(needsOpeningBalance&&(!Number.isFinite(opening)||opening<=0)){setMessage("Enter the actual opening account equity for this strategy's first valuation report.");return;}
  if(!Number.isFinite(closing)||closing<0){setMessage("Calculated closing equity must be zero or greater.");return;}
  setBusy(true);setMessage("");
  const r=await fetch("/api/trader/report",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({strategyId:selected,reportDate:new Date().toISOString().slice(0,10),openingBalance:needsOpeningBalance?opening:null,closingBalance:closing,externalDeposit:Number(deposit||0),externalWithdrawal:Number(withdrawal||0),realizedPnl:Number(realized||0),unrealizedPnl:Number(unrealized||0),note,positionsFlat:false})});
  const j=await r.json();setMessage(r.ok?"Valuation report submitted for administrator review.":j.error||"Report submission failed.");
  if(r.ok){setOpeningBalance("");setDeposit("0");setWithdrawal("0");setRealized("0");setUnrealized("0");setNote("");await load();}
  setBusy(false);
 }
 const inputsValid=[deposit,withdrawal,realized,unrealized].every(x=>Number.isFinite(Number(x)));
 return <section className="dashboard-content"><div className="arbi-shell">
  <Link href="/trader" className="arbi-button"><ArrowLeft size={13}/> Back to XRP scanner</Link>
  <header className="arbi-hero" style={{marginTop:12}}><div><div className="arbi-kicker">ZYNTH / TRADER PORTFOLIO</div><h1>Portfolio reporting</h1><p>Existing ZYNTH investor strategies remain separate from the read-only XRP scanner. Reports still follow the administrator verification and NAV settlement process.</p></div><ShieldCheck size={30}/></header>
  {message&&<div className="arbi-warning">{message}</div>}
  {loading?<div className="arbi-panel">Loading assigned strategies…</div>:!data.strategies?.filter((s:any)=>s.status==="active").length?<div className="arbi-empty">No active ZYNTH portfolio strategies are assigned to this Trader account. The XRP scanner remains available.</div>:<section className="arbi-panel" style={{marginTop:12}}>
   <div className="arbi-panel-head"><div><span className="arbi-eyebrow">DAILY VALUATION</span><h2>{strategy?.name||"Select an active strategy"}</h2><p>Strategy NAV is unit-based and starts at 1.000000. Record actual account equity separately from NAV.</p></div><button className="arbi-button" onClick={load}><RefreshCw size={13}/> Refresh</button></div>
   <div className="arbi-form-grid">
    <label>Strategy<select value={selected} onChange={e=>setSelected(e.target.value)}>{data.strategies.filter((s:any)=>s.status==="active").map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    {needsOpeningBalance?<label>First report · opening account equity<input inputMode="decimal" type="number" min="0.01" step="0.01" value={openingBalance} onChange={e=>setOpeningBalance(e.target.value)} placeholder="Enter actual account equity"/></label>:<label>Opening account equity<input readOnly value={money(opening)}/></label>}
    <label>External deposits<input inputMode="decimal" value={deposit} onChange={e=>setDeposit(e.target.value)}/></label>
    <label>External withdrawals<input inputMode="decimal" value={withdrawal} onChange={e=>setWithdrawal(e.target.value)}/></label>
    <label>Realised P&L this cycle<input inputMode="decimal" value={realized} onChange={e=>setRealized(e.target.value)}/></label>
    <label>Current unrealised P&L<input inputMode="decimal" value={unrealized} onChange={e=>setUnrealized(e.target.value)}/></label>
    <label style={{gridColumn:"1/-1"}}>Trader note<textarea value={note} onChange={e=>setNote(e.target.value)} rows={3}/></label>
   </div>
   {pendingReport&&<div className="arbi-warning">A valuation report is awaiting administrator review. The next report will unlock after this report is confirmed or rejected.</div>}
   {needsOpeningBalance&&<div className="arbi-warning">This is the first valuation report. Enter the real trading-account equity at the start of the reporting cycle. It does not set or change the strategy NAV.</div>}
   <div className="arbi-warning">Calculated closing equity: <strong>{money(closing)}</strong> · Previous confirmed unrealised P&L: {money(priorUnrealized)}. Reconciliation is verified by the ZYNTH settlement engine.</div>
   <button className="arbi-button primary" onClick={submit} disabled={busy||!selected||Boolean(pendingReport)||!inputsValid||(needsOpeningBalance&&(!openingBalance.trim()||!Number.isFinite(Number(openingBalance))||Number(openingBalance)<=0))||!Number.isFinite(closing)||closing<0}><FileCheck2 size={14}/>{busy?"Submitting…":"Submit valuation report"}</button>
  </section>}
 </div></section>;
}
