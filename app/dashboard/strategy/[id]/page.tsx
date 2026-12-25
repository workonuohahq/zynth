"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useParams} from "next/navigation";
import {ArrowLeft,BarChart3,Clock3,ShieldCheck} from "lucide-react";

const pct=(n:any)=>n==null||!Number.isFinite(Number(n))?"—":(Number(n)>=0?"+":"")+Number(n).toFixed(2)+"%";
const labels:any={"7d":"7D","30d":"30D","90d":"90D","since_inception":"Since inception"};

function Chart({series}:{series:any[]}){
 if(!series?.length)return <div className="strategy-chart-empty"><BarChart3 size={22}/><span>No confirmed NAV history yet.</span></div>;
 const w=900,h=280,p=24,v=series.map(x=>Number(x.nav)),min=Math.min(...v),max=Math.max(...v),range=max-min||1;
 const pts=series.map((x,i)=>{const xx=p+i/Math.max(series.length-1,1)*(w-p*2),yy=h-p-(Number(x.nav)-min)/range*(h-p*2);return xx+","+yy}).join(" ");
 return <div className="strategy-chart"><svg viewBox={"0 0 "+w+" "+h}><polyline points={pts} fill="none" className="chart-line"/></svg><div className="chart-caption"><span>{series[0]?.date}</span><span>{series[series.length-1]?.date}</span></div></div>;
}

export default function StrategyPage(){
 const {id}=useParams<{id:string}>();
 const[period,setPeriod]=useState("since_inception"),[d,setD]=useState<any>(),[loading,setLoading]=useState(true),[error,setError]=useState("");
 useEffect(()=>{setLoading(true);setError("");fetch("/api/strategies/"+id+"/intelligence?period="+period,{cache:"no-store"}).then(async r=>{const x=await r.json();if(!r.ok)throw Error(x.error||"Unable to load strategy.");return x}).then(setD).catch(e=>setError(e.message)).finally(()=>setLoading(false))},[id,period]);
 if(loading&&!d)return <section className="dashboard-content dashboard-spacing-page"><div className="premium-empty"><BarChart3 size={22}/><h3>Loading strategy intelligence</h3></div></section>;
 if(error)return <section className="dashboard-content dashboard-spacing-page"><div className="notice">{error}</div></section>;
 const s=d?.strategy||{},p=d?.performance||{},r=d?.risk||{},c=d?.capacity||{},l=d?.liquidity||{};
 const redemption=l.redemption_window_days==null?null:l.redemption_window_days===1?"Daily":"Every "+l.redemption_window_days+" days";
 const processing=l.processing_time_min_business_days==null?null:l.processing_time_max_business_days==null?l.processing_time_min_business_days+" business day":l.processing_time_min_business_days+"–"+l.processing_time_max_business_days+" business days";
 const lock=l.lock_period_days==null?null:l.lock_period_days+" day"+(l.lock_period_days===1?"":"s");
 return <section className="dashboard-content dashboard-spacing-page strategy-intelligence-page">
  <header className="dashboard-header premium-header"><div><span className="eyebrow">ZYNTH / STRATEGY INTELLIGENCE</span><h1>{s.name||"Strategy"}</h1>{s.description&&<p>{s.description}</p>}</div><Link className="fund-btn secondary-dark" href="/dashboard/investments"><ArrowLeft size={16}/> Investments</Link></header>
  {d?.risk_controls?.risk_frozen&&<div className="strategy-freeze-banner"><ShieldCheck size={18}/><div><b>Strategy paused</b><span>{d.risk_controls.risk_freeze_reason||"Risk control threshold breached. New investments are disabled."}</span></div></div>}
  <section className="strategy-intelligence-hero"><div><span>CURRENT NAV</span><strong>{Number(s.nav||0).toFixed(6)}</strong></div><div><span>{labels[period]} RETURN</span><strong>{pct(p.return_pct)}</strong></div><div><span>CURRENT DRAWDOWN</span><strong>{pct(p.current_drawdown_pct??d?.behaviour?.current_drawdown_pct)}</strong></div></section>
  <section className="strategy-period-tabs" aria-label="Performance period">{(Object.entries(labels) as [string,string][]).map(([k,v])=><button type="button" key={k} className={period===k?"active":""} aria-pressed={period===k} onClick={()=>setPeriod(k)}>{v}</button>)}</section>
  <section className="panel strategy-performance-panel"><div className="panel-head"><div><span className="muted">PERFORMANCE</span><h2>NAV history</h2></div><span className="secure-chip"><ShieldCheck size={12}/> Confirmed NAV</span></div><Chart series={d?.series||[]}/></section>
  <section className="panel strategy-essentials"><div className="panel-head"><div><span className="muted">AT A GLANCE</span><h2>Risk & redemption terms</h2></div><Clock3 size={18}/></div><div className="strategy-essentials-grid">
   <div><span>Maximum drawdown</span><b>{pct(r.maximum_drawdown_pct)}</b></div>
   {redemption&&<div><span>Redemption window</span><b>{redemption}</b></div>}
   {processing&&<div><span>Processing time</span><b>{processing}</b></div>}
   {lock&&<div><span>Lock period</span><b>{lock}</b></div>}
  </div>{typeof c.accepting_new_capital==="boolean"&&<div className={"strategy-capacity-status "+(c.accepting_new_capital?"open":"full")}><i/>{c.accepting_new_capital?"Accepting new capital":"Not accepting new capital"}</div>}</section>
 </section>;
}
