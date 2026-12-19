"use client";
import {useEffect,useState} from "react";
import {pwaFetch} from "@/lib/pwa/client";
import {Activity,AlertTriangle,ArrowUpRight,CalendarDays,Clock3,RefreshCw,ShieldCheck,Target,TrendingUp,UsersRound} from "lucide-react";

const number=(v:any)=>Number(v||0).toLocaleString("en-NG");
const rate=(v:any)=>`${Number(v||0).toFixed(2)}%`;
const money=(v:any)=>`₦${Number(v||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const day=(v:string)=>new Date(`${v}T12:00:00Z`).toLocaleDateString("en-NG",{day:"numeric",month:"short",year:"numeric",timeZone:"Africa/Lagos"});
const dateInLagos=()=>{
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
 return `${p.year}-${p.month}-${p.day}`;
};

export default function ZpaInsightsPanel({finance}:{finance?:any}){
 const [days,setDays]=useState(90);
 const [refreshKey,setRefreshKey]=useState(0);
 const [data,setData]=useState<any>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");

 useEffect(()=>{
  let active=true;
  const to=dateInLagos();
  const end=new Date(`${to}T12:00:00Z`);
  end.setUTCDate(end.getUTCDate()-(days-1));
  const from=`${end.getUTCFullYear()}-${String(end.getUTCMonth()+1).padStart(2,"0")}-${String(end.getUTCDate()).padStart(2,"0")}`;
  setLoading(true);setError("");
  pwaFetch(`/api/zpa/insights?from=${from}&to=${to}`,{cache:"no-store"})
   .then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error||"Unable to load ZPA insights.");return j;})
   .then(j=>{if(active)setData(j);})
   .catch(e=>{if(active)setError(e instanceof Error?e.message:"Unable to load ZPA insights.");})
   .finally(()=>{if(active)setLoading(false);});
  return ()=>{active=false;};
 },[days,refreshKey]);

 const c=data?.conversion||{},p=data?.pipeline||{},q=data?.attribution_quality||{};
 const defs=data?.definitions||{};
 const admin=data?.scope==="admin",lead=data?.scope==="lead_zpa";
 return <section className="zpi-panel">
  <div className="zpi-head">
   <div><span className="muted">ZPA PERFORMANCE INTELLIGENCE</span><h2>Conversion & pipeline insights</h2><p>One reporting definition shared across Admin, Lead ZPA and ZPA workspaces.</p></div>
   <span className="zpi-icon"><TrendingUp size={18}/></span>
  </div>
  <div className="zpi-toolbar">
   <div className="zpi-periods" role="group" aria-label="Reporting period">
    {[30,90,365].map(n=><button key={n} type="button" className={days===n?"active":""} onClick={()=>setDays(n)}>{n===365?"12 months":`${n} days`}</button>)}
   </div>
   <span className="zpi-range"><CalendarDays size={13}/>{data?.period?day(data.period.from)+" – "+day(data.period.to):"Reporting period"}</span>
   <button className="zpi-refresh" type="button" onClick={()=>setRefreshKey(v=>v+1)} aria-label="Refresh reporting"><RefreshCw size={14}/></button>
  </div>
  {finance&&<div className="zpi-wallet">
   <div className="zpi-wallet-top"><div><span className="zpi-wallet-label">AVAILABLE ZPA EARNINGS</span><strong>{money(finance.available)}</strong><small><ShieldCheck size={12}/> Separate ZPA ledger · Ready for withdrawal</small></div><a href="/dashboard/withdraw">Withdraw earnings <ArrowUpRight size={14}/></a></div>
   <div className="zpi-wallet-breakdown">
    <div><span>Qualifying</span><b>{money(finance.qualifying)}</b></div><div><span>Pending</span><b>{money(finance.pending)}</b></div><div><span>Month-end withheld</span><b>{money(finance.monthEndWithheld)}</b></div><div><span>Qualified capital</span><b>{money(finance.qualifiedCapital)}</b></div><div><span>Capital incentives earned</span><b>{money(finance.capitalEarned)}</b></div><div><span>Milestone incentives earned</span><b>{money(finance.milestoneEarned)}</b></div>
   </div>
   <div className="zpi-wallet-foot"><span>Capital incentive rate {Number(finance.capitalRate||0).toFixed(2)}%</span><span>Minimum first investment {money(finance.minimumInvestment)}</span></div>
  </div>}
  {loading&&!data?<div className="zpi-loading"><RefreshCw size={15} className="spin"/> Calculating verified acquisition outcomes…</div>:null}
  {error?<div className="zpi-error" role="alert">{error}</div>:null}
  {data&&!loading?<>
   <div className="zpi-conversion-grid">
    <div className="zpi-metric"><span>Registrations</span><strong>{number(c.registered)}</strong><small>Attributed in this period</small></div>
    <div className="zpi-metric"><span>Registration → investment</span><strong>{rate(c.registration_to_investment_rate)}</strong><small>{number(c.invested)} first investments</small></div>
    <div className="zpi-metric"><span>Investment → qualification</span><strong>{rate(c.investment_to_qualification_rate)}</strong><small>{number(c.qualified)} qualified acquisitions</small></div>
    <div className="zpi-metric"><span>Overall cohort conversion</span><strong>{rate(c.team_conversion_rate)}</strong><small>Qualified ÷ registrations</small></div>
   </div>
   <div className="zpi-section-title"><div><b>Pipeline ageing</b><small>Current outstanding acquisitions, independent of the selected registration period.</small></div><Activity size={16}/></div>
   <div className="zpi-pipeline-grid">
    <div><span>Awaiting investment</span><strong>{number(p.awaiting_total)}</strong><small>{number(p.awaiting_over_7_days)} older than 7 days</small></div>
    <div className={Number(p.awaiting_over_14_days)>0?"attention":""}><span>Awaiting over 14 days</span><strong>{number(p.awaiting_over_14_days)}</strong><small>Needs follow-up</small></div>
    <div><span>Currently qualifying</span><strong>{number(p.qualifying_total)}</strong><small>{number(p.qualifying_due_7_days)} deadline within 7 days</small></div>
    <div className={Number(p.qualifying_overdue)>0?"attention":""}><span>Qualification overdue</span><strong>{number(p.qualifying_overdue)}</strong><small>Past qualification deadline</small></div>
   </div>
   {(admin||lead)&&<div className="zpi-lists">
    {!!(data.top_zpas||[]).length&&<div className="zpi-list">
     <div className="zpi-section-title"><div><b>Top ZPA performers</b><small>Ranked by qualified acquisitions in the selected registration cohort.</small></div><Target size={16}/></div>
     {data.top_zpas.slice(0,8).map((z:any,i:number)=><div className="zpi-person-row" key={z.zpa_id}><span className="zpi-rank">{i+1}</span><div><b>{z.name||"ZPA"}</b><small>{number(z.registrations)} registrations · {number(z.invested)} invested</small></div><strong>{number(z.qualified)} qualified <small>{rate(z.conversion_rate)}</small></strong></div>)}
    </div>}
    {!!(data.inactive_team_members||[]).length&&<div className="zpi-list">
     <div className="zpi-section-title"><div><b>Team members needing attention</b><small>Active assigned ZPAs with no acquisition in the last 30 days.</small></div><Clock3 size={16}/></div>
     {data.inactive_team_members.map((z:any)=><div className="zpi-person-row" key={z.zpa_id}><span className="zpi-warning"><AlertTriangle size={14}/></span><div><b>{z.name}</b><small>{z.last_acquisition_at?"Last acquisition "+day(z.last_acquisition_at):"No acquisition recorded yet"}</small></div><strong>{z.days_since_activity===null?"No activity":number(z.days_since_activity)+" days"}</strong></div>)}
    </div>}
   </div>}
   {admin&&!!(data.lead_teams||[]).length&&<div className="zpi-list zpi-team-list">
    <div className="zpi-section-title"><div><b>Teams needing management attention</b><small>Historical team-attributed cohort conversion, ageing pipeline and active team activity.</small></div><UsersRound size={16}/></div>
    {data.lead_teams.map((t:any)=><div className="zpi-team-row" key={t.lead_zpa_id}><div><b>{t.name} · {t.is_active?"Active Lead":"Historical Lead"}</b><small>{number(t.team_size)} active assigned ZPAs · {number(t.registrations)} registrations · {number(t.qualified)} qualified</small></div><div><strong>{rate(t.conversion_rate)} conversion</strong><small>{number(t.awaiting_over_14_days)} awaiting over 14 days · {number(t.inactive_members)} inactive members</small></div></div>)}
   </div>}
   {(Number(q.legacy_unverified)>0||Number(q.unassigned_at_acquisition)>0)&&<div className="zpi-attribution-note"><AlertTriangle size={15}/><span><b>Attribution quality needs review.</b> {number(q.legacy_unverified)} legacy acquisitions have no provable historical team owner; {number(q.unassigned_at_acquisition)} were recorded without an assigned Lead ZPA. These are not silently assigned to today's team.</span></div>}
   <details className="zpi-definitions"><summary>Reporting definitions & methodology</summary><ul>
    <li><b>Registration cohort:</b> acquisitions attributed within the selected dates; conversion outcomes are measured through the period end.</li>
    <li><b>Registration → investment:</b> cohort members with a first investment by period end ÷ cohort registrations.</li>
    <li><b>Investment → qualification:</b> qualified cohort members by period end ÷ cohort members with a first investment by period end.</li>
    <li><b>Overall conversion:</b> qualified cohort members ÷ cohort registrations.</li>
    <li><b>Pipeline ageing:</b> current outstanding statuses, regardless of the selected cohort dates.</li>
    <li><b>Qualified capital:</b> intentionally excluded. It remains separate from commissions and this conversion report.</li>
    {defs.registration_cohort?<li>{defs.registration_cohort}</li>:null}
   </ul></details>
  </>:null}
  <style jsx global>{`
   .zpi-panel{background:linear-gradient(145deg,#121412,#0d0f0e);border:1px solid #292d28;border-radius:15px;padding:18px;margin:0;color:#f4f4f4}
   .zpi-head,.zpi-toolbar,.zpi-section-title,.zpi-person-row,.zpi-team-row{display:flex;align-items:center;justify-content:space-between;gap:14px}
   .zpi-head h2{font-size:19px;letter-spacing:-.035em;margin:8px 0 5px}.zpi-head p,.zpi-section-title small{color:#858585;font-size:12px;line-height:1.5;margin:0}
   .zpi-icon{width:38px;height:38px;display:grid;place-items:center;border-radius:12px;background:#241d11;color:#d6b36a}
   .zpi-toolbar{margin:14px 0 12px;flex-wrap:wrap}.zpi-periods{display:flex;gap:5px;background:#090909;border:1px solid #252525;padding:4px;border-radius:10px}
   .zpi-periods button,.zpi-refresh{background:transparent;border:0;border-radius:7px;padding:8px 11px;color:#999;font-size:11px}.zpi-periods button.active{background:#302719;color:#f0d39b}.zpi-refresh{border:1px solid #292929;padding:8px}
   .zpi-range{display:flex;align-items:center;gap:7px;color:#999;font-size:11px}
   .zpi-wallet{margin:14px 0 16px;padding:14px;border:1px solid #393327;border-radius:12px;background:linear-gradient(135deg,#1a1914,#10120f)}
   .zpi-wallet-top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-bottom:12px;border-bottom:1px solid #302d25}
   .zpi-wallet-top>div{display:grid;gap:5px;min-width:0}.zpi-wallet-label{font-size:9px;letter-spacing:.12em;font-weight:800;color:#c4a66b}.zpi-wallet-top strong{font-size:25px;letter-spacing:-.045em;color:#f3ead8}.zpi-wallet-top small{display:flex;align-items:center;gap:5px;color:#8d8b80;font-size:10px}
   .zpi-wallet-top>a{display:inline-flex;align-items:center;gap:6px;flex:none;padding:9px 11px;border:1px solid #6b5734;border-radius:8px;background:#2b2418;color:#e8d3a5;text-decoration:none;font-size:10px;font-weight:750}
   .zpi-wallet-breakdown{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;padding:12px 0}
   .zpi-wallet-breakdown>div{min-width:0}.zpi-wallet-breakdown span,.zpi-wallet-foot span{display:block;color:#88877f;font-size:9px;line-height:1.4}.zpi-wallet-breakdown b{display:block;margin-top:4px;color:#d9d5ca;font-size:11px;overflow-wrap:anywhere}
   .zpi-wallet-foot{display:flex;justify-content:space-between;gap:10px;padding-top:9px;border-top:1px solid #282a25}
   .zpi-conversion-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}
   .zpi-metric,.zpi-pipeline-grid>div{border:1px solid #272d28;background:#0d100e;border-radius:11px;padding:12px;min-width:0}
   .zpi-metric span,.zpi-pipeline-grid span{display:block;color:#999;font-size:10px;line-height:1.4;min-height:28px}
   .zpi-metric strong,.zpi-pipeline-grid strong{display:block;font-size:22px;letter-spacing:-.04em;margin:7px 0 4px}
   .zpi-metric small,.zpi-pipeline-grid small{display:block;color:#777;font-size:10px;line-height:1.5}
   .zpi-section-title{margin:16px 0 9px}.zpi-section-title b{display:block;font-size:13px}.zpi-section-title small{display:block;margin-top:4px}
   .zpi-pipeline-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.zpi-pipeline-grid>div.attention{border-color:#694a30;background:#1c140d}.zpi-pipeline-grid>div.attention strong{color:#e4b66e}
   .zpi-lists{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.zpi-list{border:1px solid #272d28;border-radius:11px;padding:12px;margin-top:10px;min-width:0}
   .zpi-person-row,.zpi-team-row{padding:10px 0;border-top:1px solid #222}.zpi-person-row>div,.zpi-team-row>div{min-width:0;flex:1}.zpi-person-row b,.zpi-team-row b{display:block;font-size:11px}.zpi-person-row small,.zpi-team-row small{display:block;color:#858585;font-size:10px;margin-top:4px;line-height:1.45}
   .zpi-person-row>strong,.zpi-team-row>div+div{text-align:right;font-size:10px;white-space:nowrap}.zpi-person-row>strong small{color:#d6b36a}
   .zpi-rank,.zpi-warning{width:25px;height:25px;border-radius:8px;display:grid;place-items:center;background:#211b10;color:#d6b36a;font-size:10px;flex:none}.zpi-warning{background:#24170f;color:#d99b58}
   .zpi-team-list{margin-top:10px}.zpi-attribution-note{display:flex;align-items:flex-start;gap:10px;background:#21190f;border:1px solid #594329;border-radius:11px;padding:12px;margin-top:14px;color:#d7b77d;font-size:11px;line-height:1.55}.zpi-attribution-note svg{flex:none;margin-top:1px}
   .zpi-definitions{margin-top:15px;border-top:1px solid #272727;padding-top:12px;color:#999;font-size:11px}.zpi-definitions summary{cursor:pointer;color:#d2b579;font-weight:700}.zpi-definitions ul{padding-left:18px;line-height:1.65}.zpi-definitions li{margin:5px 0}
   .zpi-loading{display:flex;align-items:center;gap:9px;color:#999;font-size:12px;padding:18px 0}.zpi-error{background:#241313;border:1px solid #563737;color:#ffbcbc;padding:12px;border-radius:10px;font-size:12px}
   @media(max-width:760px){.zpi-wallet-breakdown{grid-template-columns:repeat(2,minmax(0,1fr))}.zpi-panel{padding:14px}.zpi-conversion-grid,.zpi-pipeline-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.zpi-lists{grid-template-columns:1fr}.zpi-metric strong,.zpi-pipeline-grid strong{font-size:21px}.zpi-range{order:3;width:100%}}
   @media(max-width:420px){.zpi-wallet-top{align-items:flex-start;flex-direction:column}.zpi-wallet-foot{flex-direction:column}.zpi-conversion-grid,.zpi-pipeline-grid{grid-template-columns:1fr 1fr}.zpi-metric,.zpi-pipeline-grid>div{padding:11px}.zpi-person-row>strong{white-space:normal}}
  `}</style>
 </section>;
}
