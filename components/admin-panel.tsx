"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {Activity,ArrowDownToLine,ArrowDownLeft,ArrowUpRight,ArrowLeftRight,BarChart3,Bell,CheckCircle2,ChevronRight,ChevronDown,Clock3,Eye,RefreshCw,Settings2,ShieldCheck,TrendingUp,Users,Target,X,XCircle,Zap,Pencil,Pause,Play,Archive,Trash2,Gift,Headphones,LogOut,Send,Smartphone,Snowflake,Globe2,WalletCards} from "lucide-react";
import AdminUsers from "@/components/admin-users";
import AdminKyc from "@/components/admin-kyc";
import ThemeSwitcher from "@/components/theme-switcher";
import AdminInvestmentSettings from "@/components/admin-investment-settings";
import AdminRegistrationSecurity from "@/components/admin-registration-security";
import AdminStrategyForm from "@/components/admin-strategy-form";
import AdminTraders from "@/components/admin-traders";
import AdminNotificationCenter from "@/components/admin-notification-center";
import AdminBroadcastCenter from "@/components/admin-broadcast-center";
import AdminNotificationBell from "@/components/admin-notification-bell";
import AdminReferralCenter from "@/components/admin-referral-center";
import AdminSupportCenter from "@/components/admin-support-center";
import AdminZynthTrade from "@/components/admin-zynth-trade";
import AdminZpa from "@/components/admin-zpa";
import AdminTransactions from "@/components/admin-transactions";
import AdminRisk from "@/components/admin-risk";
import AdminMemberDeactivation from "@/components/admin-member-deactivation";
import AdminPwa from "@/components/admin-pwa";
import AdminChristmasExperience from "@/components/admin-christmas-experience";
import AdminPublicSiteSettings from "@/components/admin-public-site-settings";
import AdminAnalyticsSettings from "@/components/admin-analytics-settings";

const money=(n:any)=>`₦${Number(n||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const pct=(n:any)=>`${Number(n||0).toFixed(2)}%`;

export default function AdminPanel({initialData,adminEmail}:{initialData:any;adminEmail:string}){
 const[data,setData]=useState(initialData||{}),[tab,setTab]=useState("overview"),[refreshing,setRefreshing]=useState(false),[refreshKey,setRefreshKey]=useState(0),[openNav,setOpenNav]=useState(""),[reports,setReports]=useState<any[]>([]),[history,setHistory]=useState<any[]>([]),[strategies,setStrategies]=useState<any[]>([]),[traders,setTraders]=useState<any[]>([]),[editingStrategy,setEditingStrategy]=useState<any>(null),[strategyFormOpen,setStrategyFormOpen]=useState(false),[notificationTemplates,setNotificationTemplates]=useState<any[]>([]),[busy,setBusy]=useState(""),[notice,setNotice]=useState(""),[preview,setPreview]=useState<any>(null),[previewBusy,setPreviewBusy]=useState("");
 async function load(){
  const [q,s,t,n,support]=await Promise.all([
   fetch("/api/admin/settlements").then(r=>r.json()),
   fetch("/api/admin/strategies").then(r=>r.json()),
   fetch("/api/admin/traders").then(r=>r.json()),
   fetch("/api/admin/notification-templates").then(r=>r.json()),
   fetch("/api/admin/support").then(r=>r.ok?r.json():{tickets:[]}).catch(()=>({tickets:[]}))
  ]);
  const supportUnread=Number(support.attention_count||0);setReports(q.reports||[]);setHistory(q.history||[]);setStrategies(s.strategies||[]);setTraders(t.traders||[]);setNotificationTemplates(n.templates||[]);setData((x:any)=>({...x,support_unread_count:supportUnread,pending_reports:(q.pending_reports??x.pending_reports),pending_report_queue:(q.pending_report_queue??x.pending_report_queue),strategies:(s.strategies?.length??x.strategies),traders:(t.traders?.length??x.traders)}));
 }
 async function refreshData(){setRefreshing(true);setNotice("");try{await load();setRefreshKey(x=>x+1);setNotice("Admin data refreshed.");window.setTimeout(()=>setNotice(""),3000)}catch(e){setNotice(e instanceof Error?e.message:"Could not refresh admin data.")}finally{setRefreshing(false)}}
 useEffect(()=>{load();const timer=window.setInterval(async()=>{try{const r=await fetch("/api/admin/support",{cache:"no-store"});if(!r.ok)return;const j=await r.json();const unread=Number(j.attention_count||0);setData((x:any)=>({...x,support_unread_count:unread}));}catch{}} ,15000);return()=>window.clearInterval(timer)},[]);
 useEffect(()=>{const handler=()=>setTab("notifications");window.addEventListener("zynth-admin-open-notifications",handler);return()=>window.removeEventListener("zynth-admin-open-notifications",handler)},[]);
 async function act(id:string,a:string){
  setBusy(id);setNotice("");
  let reason="";
  if(a==="reject")reason=window.prompt("Reason for rejection")||"Report rejected";
  const r=await fetch("/api/admin/settlements",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({reportId:id,action:a,reason})});
  const j=await r.json();
  setNotice(r.ok?(a==="confirm"?"Settlement confirmed and investor NAV updated.":"Report rejected."):(j.error||"Action failed."));
  await load();setBusy("");
 }
 async function openPreview(id:string){
  setPreviewBusy(id);setNotice("");
  const r=await fetch("/api/admin/settlements",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({reportId:id,action:"preview"})});
  const j=await r.json();
  if(!r.ok)setNotice(j.error||"Could not load settlement preview.");
  else setPreview(j);
  setPreviewBusy("");
}
const closePreview=()=>setPreview(null);
 return <div className="admin-frame">
  <aside className="admin-sidebar">
   <Link href="/dashboard" className="admin-brand"><span className="brand-mark">Z</span><span>ZYNTH</span><small>ADMIN</small></Link>
   <div className="admin-nav-label">CONTROL CENTER</div>
   <nav className="admin-list-nav" aria-label="Admin control center">
    <button className={tab==="overview"?"admin-list-item active":"admin-list-item"} onClick={()=>{setTab("overview");setOpenNav("")}}><span className="admin-list-icon"><BarChart3 size={16}/></span><span className="admin-list-label">Overview</span>{Number(data.pending_reports||0)>0&&<em>{data.pending_reports}</em>}</button>
    {[
      {id:"money",label:"Money Movement",tag:"FLOW",Icon:ArrowLeftRight,active:["deposits","withdrawals","redemptions","transactions","payment-settings"].includes(tab),badge:(Number(data.pending_deposits)||0)+(Number(data.withdrawals_pending)||0),items:[
        {k:"deposits",l:"Deposits",d:"Incoming funds",i:ArrowDownLeft,b:Number(data.pending_deposits||0),tone:"deposit"},
        {k:"withdrawals",l:"Withdrawals",d:"Outgoing funds",i:ArrowUpRight,b:Number(data.withdrawals_pending||0),tone:"withdrawal"},
        {k:"redemptions",l:"Redemptions",d:"Investor exits",i:ArrowLeftRight,tone:"redemption"},
        {k:"transactions",l:"Transactions",d:"Master ledger",i:Activity,tone:"transaction"},
        {k:"payment-settings",l:"Payment settings",d:"Gateways & funding channels",i:Settings2,tone:"transaction"}
      ]},
      {id:"strategy-operations",label:"Strategy Operations",tag:"STRATEGY",Icon:TrendingUp,active:["settlements","strategies"].includes(tab),badge:Number(data.pending_reports||0),items:[
        {k:"settlements",l:"Settlements",d:"Verify trader reports",i:Clock3,b:Number(data.pending_reports||0),tone:"transaction"},
        {k:"strategies",l:"Strategies",d:"Strategy book & setup",i:TrendingUp,b:Number(data.strategies||0),tone:"redemption"}
      ]},
      {id:"people",label:"People & Trading",tag:"ACCOUNTS",Icon:Users,active:["members","investors","zpas","lead-zpas","traders","zynth-trade","member-deactivation"].includes(tab),items:[
        {k:"members",l:"Members",d:"Standard member accounts",i:Users,tone:"deposit"},
        {k:"member-deactivation",l:"Auto Deactivation",d:"Five-day notice & account controls",i:Clock3,tone:"withdrawal"},
        {k:"investors",l:"Investors",d:"Qualified investor accounts",i:Users,b:Number(data.investors||0),tone:"deposit"},
        {k:"zpas",l:"ZPAs",d:"ZPA partner accounts",i:Target,tone:"deposit"},
        {k:"lead-zpas",l:"Lead ZPAs",d:"ZPA team leaders",i:Users,tone:"redemption"},
        {k:"traders",l:"Traders",d:"Arbitrage scanner access",i:TrendingUp,tone:"withdrawal"},
        {k:"zynth-trade",l:"ZYNTH Trade",d:"Automated reporting desk",i:Zap,tone:"transaction"}
      ]},
      {id:"trust",label:"Trust & Compliance",tag:"CONTROL",Icon:ShieldCheck,active:["kyc","risk"].includes(tab),items:[
        {k:"kyc",l:"KYC & AML",d:"Identity & verification",i:ShieldCheck,tone:"deposit"},
        {k:"risk",l:"Risk & Compliance",d:"Risk monitoring",i:Activity,tone:"withdrawal"}
      ]},
      {id:"communications",label:"Communications & Support",tag:"ENGAGE",Icon:Bell,active:["notifications","broadcasts","support"].includes(tab),badge:Number(data.support_unread_count||0),items:[
        {k:"notifications",l:"Notifications",d:"Templates & delivery",i:Bell,tone:"deposit"},
        {k:"broadcasts",l:"Messaging Broadcast",d:"Audience announcements",i:Send,tone:"transaction"},
        {k:"support",l:"Customer Service",d:"Support inbox",i:Headphones,b:Number(data.support_unread_count||0),tone:"withdrawal"}
      ]},
      {id:"growth",label:"Growth & Referrals",tag:"GROWTH",Icon:Gift,active:["referrals","zpa"].includes(tab),items:[
        {k:"referrals",l:"Referrals",d:"Referral programme",i:Gift,tone:"deposit"},
        {k:"zpa",l:"ZPA",d:"Acquisition partners",i:Target,tone:"redemption"}
      ]},
      {id:"extras",label:"Extras",tag:"MORE",Icon:Zap,active:["pwa","christmas","public-site","analytics"].includes(tab),items:[
        {k:"pwa",l:"PWA",d:"App installation & experience",i:Smartphone,tone:"deposit"},
        {k:"christmas",l:"Christmas Experience",d:"Seasonal app experience",i:Snowflake,tone:"redemption"},
        {k:"public-site",l:"Public Identity & SEO",d:"Brand presence & discovery",i:Globe2,tone:"transaction"},
        {k:"analytics",l:"Google Analytics",d:"Traffic & page measurement",i:Activity,tone:"deposit"}
      ]},
      {id:"settings",label:"Settings",tag:"SYSTEM",Icon:Settings2,active:["settings","registration-security"].includes(tab),items:[
        {k:"settings",l:"Investment & Vault",d:"Engine, liquidity, fees & settlement",i:WalletCards,tone:"deposit"},
        {k:"registration-security",l:"Registration security",d:"Human verification & abuse controls",i:ShieldCheck,tone:"withdrawal"}
      ]}
    ].map((group:any)=>{
      const GroupIcon=group.Icon;
      const isOpen=openNav===group.id;
      return <div key={group.id} className={"admin-money-nav "+(group.id==="settings"?"admin-settings-nav ":"")+(isOpen?"open":"")}>
        <button className={group.active?"admin-list-item active":"admin-list-item"} onClick={()=>setOpenNav(isOpen?"":group.id)} aria-expanded={isOpen} aria-controls={"admin-subnav-"+group.id}>
          <span className="admin-list-icon"><GroupIcon size={16}/></span><span className="admin-list-label">{group.label}</span><span className="admin-money-meta">{group.tag}</span><span className="admin-money-chevron"><ChevronRight size={13}/></span>
          {Number(group.badge||0)>0&&<em>{group.badge}</em>}
        </button>
        {isOpen&&<div className="admin-money-subnav" id={"admin-subnav-"+group.id}>
          <div className="admin-money-subnav-head"><span>{group.label.toUpperCase()}</span><small>{group.items.length} destinations</small></div>
          {group.items.map((item:any)=>{
            const ItemIcon=item.i;
            return <button key={item.k} className={tab===item.k?"active":""} onClick={()=>{setOpenNav(group.id==="settings"?"settings":"");if(item.k==="payment-settings"){window.location.href="/admin/payments";return;}setTab(item.k)}}>
              <span className={"admin-money-subicon "+(item.tone||"transaction")}><ItemIcon size={13}/></span><span><b>{item.l}</b><small>{item.d}</small></span>
              {Number(item.b||0)>0&&<b>{item.b}</b>}
            </button>
          })}
        </div>}
      </div>
    })}

   </nav>
   <div className="admin-sidebar-bottom"><span className="admin-session"><i/>Online</span><div className="admin-identity"><span className="avatar">A</span><span><b>Administrator</b><small>{adminEmail}</small></span></div><form action="/auth/signout" method="post" className="admin-signout-form"><button className="admin-signout" type="submit"><LogOut size={14}/><span>Sign out</span></button></form></div>
  </aside>
  <main className="admin-main">
    <header className="admin-topbar"><div><div className="eyebrow-row"><span className="eyebrow">ZYNTH / ADMIN</span><span className="live-dot"><i/> CONTROL ONLINE</span></div><h1>{tab==="overview"?"Control center":tab==="pwa"?"PWA":tab==="christmas"?"Christmas Experience":tab==="public-site"?"Public Identity & SEO":tab==="settings"?"Investment & Vault":tab==="registration-security"?"Registration security":tab.charAt(0).toUpperCase()+tab.slice(1)}</h1><p>{tab==="public-site"?"Manage verified business identity, public pages, legal drafts and search appearance.":tab==="settings"?"Manage investment engine, liquidity, transaction fees and daily settlement rules.":tab==="registration-security"?"Control registration verification and automated abuse prevention.":"Portfolio operations, strategy settlement and investor controls."}</p></div><div className="admin-top-actions"><AdminNotificationBell/><ThemeSwitcher/><form action="/auth/signout" method="post"><button className="ghost admin-signout-top" type="submit"><LogOut size={14}/> Sign out</button></form><button className="ghost admin-refresh" onClick={refreshData} disabled={refreshing}><RefreshCw size={15} className={refreshing?"spin":""}/> {refreshing?"Refreshing…":"Refresh data"}</button></div></header>
   {notice&&<div className="admin-notice">{notice}</div>}

   {tab==="public-site"&&<section className="admin-section"><AdminPublicSiteSettings/></section>}
   {tab==="analytics"&&<section className="admin-section"><AdminAnalyticsSettings/></section>}
   {tab==="member-deactivation"&&<AdminMemberDeactivation/>}
   {tab==="christmas"&&<section className="admin-section"><AdminChristmasExperience/></section>}
   {tab==="pwa"&&<AdminPwa/>}

   {tab==="transactions"&&<section className="admin-section"><AdminTransactions/></section>}

   {tab==="kyc"&&<section className="admin-section"><AdminKyc/></section>}

   {tab==="overview"&&<section className="admin-section"><div className="admin-kpis">{[[TrendingUp,"AUM",money(data.aumm),"PORTFOLIO","investors"],[Users,"Investors",data.investors,"ACCOUNTS","investors"],[ShieldCheck,"Traders",data.traders,"OPERATORS","traders"],[Clock3,"Pending reports",data.pending_reports,"ACTION","settlements"],[ArrowDownToLine,"Withdrawals",data.withdrawals_pending,"ACTION","withdrawals"],[ArrowDownLeft,"Pending deposits",data.pending_deposits,"ACTION","deposits"],[ArrowLeftRight,"Pending redemptions",data.pending_redemptions,"ACTION","redemptions"],[Headphones,"Support desk",data.support_unread_count||0,"SERVICE","support"]].map(([Icon,label,val,tag,target]:any)=>{const clickable=Boolean(target);const title=target==="investors"?"Open investor accounts":target==="traders"?"Open trader operations":target==="settlements"?"Open settlement queue":target==="withdrawals"?"Open withdrawal queue":target==="deposits"?"Open deposit queue":target==="support"?"Open customer support desk":"Open redemption control";return <div className={"admin-kpi"+(clickable?" admin-kpi-clickable":"")} key={label} onClick={()=>clickable&&setTab(target)} onKeyDown={e=>{if(clickable&&(e.key==="Enter"||e.key===" ")){e.preventDefault();setTab(target)}}} role={clickable?"button":undefined} tabIndex={clickable?0:undefined} title={clickable?title:undefined}><div className="admin-kpi-top"><span className="admin-kpi-icon"><Icon size={16}/></span><em>{tag}</em></div><small>{label}</small><b>{val}</b></div>})}</div></section>}

   {tab==="settlements"&&<section className="admin-section"><section className="admin-card"><div className="admin-card-head"><div><span className="muted">DAILY VERIFICATION</span><h2>Settlement queue</h2><p>Review the complete NAV and investor impact before confirming a report.</p></div><span className="admin-count">{reports.length} pending</span></div><div className="admin-table">{reports.map(r=><div className="admin-row settlement-row" key={r.id}><div className="admin-person"><span className="avatar">T</span><span><b>{r.strategy_name}</b><small>{r.trader_name||r.trader_email} · {new Date(r.report_date).toLocaleDateString("en-NG")}</small></span></div><span>Open {money(r.opening_balance)}</span><span>Close {money(r.closing_balance)}</span><strong>{pct(r.return_pct)}</strong><div className="row-actions"><button className="details" disabled={previewBusy===r.id} onClick={()=>openPreview(r.id)}><Eye size={14}/> {previewBusy===r.id?"Reviewing":"Review"}</button><button className="approve" disabled={busy===r.id} onClick={()=>act(r.id,"confirm")}><CheckCircle2 size={14}/> Confirm</button><button className="reject" disabled={busy===r.id} onClick={()=>act(r.id,"reject")}><XCircle size={14}/> Reject</button></div></div>)}{!reports.length&&<div className="admin-empty"><CheckCircle2 size={22}/><p>Settlement queue is clear.</p></div>}</div></section><section className="admin-card settlement-history-card"><div className="admin-card-head"><div><span className="muted">AUDIT HISTORY</span><h2>Recent settlements</h2><p>Confirmed settlements are immutable. A reversal creates an audit trail and restores the prior NAV state.</p></div><span className="admin-count">{history.length}</span></div><div className="admin-table">{history.map((s:any)=><div className="admin-row settlement-row" key={s.id}><div className="admin-person"><span className="avatar">S</span><span><b>{s.strategy_name}</b><small>{new Date(s.settlement_date).toLocaleDateString("en-NG")} · {s.trader_name||s.trader_email||"Trader"}</small></span></div><span>NAV {Number(s.previous_nav||0).toFixed(2)} → {Number(s.nav||0).toFixed(2)}</span><strong>{pct(s.return_pct)}</strong><span className={s.status==="reversed"?"status-reversed":"status-settled"}>{s.status}</span>{s.status==="settled"&&<button className="details" onClick={()=>{const reason=window.prompt("Explain why this settlement must be reversed (minimum 10 characters).");if(reason&&reason.trim().length>=10){setBusy(s.id);fetch("/api/admin/settlements",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"reverse",settlementId:s.id,reason})}).then(async r=>{const j=await r.json();setNotice(r.ok?"Settlement reversed and prior NAV restored.":(j.error||"Reversal failed."));await load();setBusy("")})}}} disabled={busy===s.id}>Correct</button>}</div>)}{!history.length&&<div className="admin-empty"><Clock3 size={22}/><p>No completed settlements yet.</p></div>}</div></section></section>}

   {tab==="strategies"&&<section className="admin-section">
  <section className="admin-card strategy-create-accordion">
   <button type="button" className="strategy-create-toggle" aria-expanded={strategyFormOpen||Boolean(editingStrategy)} onClick={()=>{if(editingStrategy){setEditingStrategy(null);setStrategyFormOpen(false)}else setStrategyFormOpen(v=>!v)}} style={{width:"100%",display:"flex",alignItems:"center",justifyContent:"space-between",gap:16,padding:0,border:0,background:"transparent",color:"inherit",textAlign:"left",cursor:"pointer"}}>
    <span><span className="muted">{editingStrategy?"STRATEGY EDITOR":"STRATEGY OPERATIONS"}</span><h2 style={{margin:"6px 0 4px"}}>{editingStrategy?"Edit strategy":"Create a strategy"}</h2><span className="muted">{editingStrategy?"Update the selected strategy profile.":"Open the strategy setup form only when you need to create a new strategy."}</span></span>
    <span style={{display:"inline-flex",alignItems:"center",gap:8,flexShrink:0}}><span className="admin-count">{strategyFormOpen||editingStrategy?"Close":"Open form"}</span><ChevronDown size={18} style={{transform:strategyFormOpen||editingStrategy?"rotate(180deg)":"rotate(0deg)",transition:"transform .2s ease"}}/></span>
   </button>
  </section>
  {(strategyFormOpen||Boolean(editingStrategy))&&<AdminStrategyForm traders={traders} editStrategy={editingStrategy} onCancel={()=>{setEditingStrategy(null);setStrategyFormOpen(false)}} onSaved={()=>{setEditingStrategy(null);setStrategyFormOpen(false);load()}}/>}
  <section className="admin-card">
   <div className="admin-card-head"><div><span className="muted">STRATEGY BOOK</span><h2>Strategy management</h2><p>Full administrative control with financial safeguards. Accounting history and investor positions are never overwritten.</p></div><span className="admin-count">{strategies.length} total</span></div>
   <div className="admin-table">
    {strategies.map(s=><div className="admin-row" key={s.id}>
      <div className="admin-person"><span className="avatar">S</span><span><b>{s.name}</b><small>{s.trader_name||"Unassigned"} · {Number(s.total_units||0)>0?"Has investor activity":"No investor activity"}</small></span></div>
      <span>NAV {Number(s.nav||0).toFixed(6)}</span><span>Min {money(s.minimum_investment)}</span><strong>{String(s.status).replaceAll("_"," ")}</strong>
      <div className="row-actions">
       {s.status==="pending_review"&&<button className="approve" disabled={busy===s.id} onClick={async()=>{setBusy(s.id);const r=await fetch("/api/admin/strategies",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"approve",strategyId:s.id,name:s.name,description:s.description,traderId:s.trader_id,minimumInvestment:s.minimum_investment,maximumInvestment:s.maximum_investment})});const j=await r.json();setNotice(r.ok?"Strategy approved and published.":j.error||"Approval failed.");await load();setBusy("")}}><CheckCircle2 size={14}/> Approve</button>}
       {s.status!=="archived"&&<button className="details" onClick={()=>{setEditingStrategy(s);setStrategyFormOpen(true)}}><Pencil size={14}/> Edit</button>}
       {s.status==="active"&&<button className="details" disabled={busy===s.id} onClick={async()=>{setBusy(s.id);const r=await fetch("/api/admin/strategies",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"pause",strategyId:s.id,name:s.name,description:s.description,traderId:s.trader_id,minimumInvestment:s.minimum_investment,maximumInvestment:s.maximum_investment})});const j=await r.json();setNotice(r.ok?"Strategy paused.":j.error||"Could not pause strategy.");await load();setBusy("")}}><Pause size={14}/> Pause</button>}
       {s.status==="paused"&&<button className="approve" disabled={busy===s.id} onClick={async()=>{setBusy(s.id);const r=await fetch("/api/admin/strategies",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"approve",strategyId:s.id,name:s.name,description:s.description,traderId:s.trader_id,minimumInvestment:s.minimum_investment,maximumInvestment:s.maximum_investment})});const j=await r.json();setNotice(r.ok?"Strategy resumed and published.":j.error||"Could not resume strategy.");await load();setBusy("")}}><Play size={14}/> Resume</button>}
       {s.status!=="archived"&&<button className="reject" disabled={busy===s.id} onClick={async()=>{if(!window.confirm("Archive this strategy? This is the safe terminal action and cannot be undone."))return;setBusy(s.id);const r=await fetch("/api/admin/strategies",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"archive",strategyId:s.id,name:s.name,description:s.description,traderId:s.trader_id,minimumInvestment:s.minimum_investment,maximumInvestment:s.maximum_investment})});const j=await r.json();setNotice(r.ok?"Strategy archived.":j.error||"Could not archive strategy.");await load();setBusy("")}}><Archive size={14}/> Archive</button>}
       {Number(s.total_units||0)===0&&s.status!=="archived"&&<button className="reject" disabled={busy===s.id} onClick={async()=>{if(!window.confirm("Permanently delete this unused strategy? This cannot be undone."))return;setBusy(s.id);const r=await fetch("/api/admin/strategies",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"delete",strategyId:s.id})});const j=await r.json();setNotice(r.ok?"Strategy deleted.":j.error||"Could not delete strategy.");await load();setBusy("")}}><Trash2 size={14}/> Delete</button>}
      </div>
    </div>)}{!strategies.length&&<div className="admin-empty"><TrendingUp size={22}/><p>No strategies found.</p></div>}
   </div>
  </section>
 </section>}

   {tab==="investors"&&<section className="admin-section"><section className="admin-card admin-users-card"><div className="admin-card-head"><div><span className="muted">INVESTOR DIRECTORY</span><h2>Investors</h2><p>Qualified investors only. Investor access is earned through a retained, active strategy position.</p></div></div><AdminUsers initialUsers={[]} refreshKey={refreshKey}/></section></section>}
   {tab==="members"&&<section className="admin-section"><section className="admin-card admin-users-card"><div className="admin-card-head"><div><span className="muted">MEMBER DIRECTORY</span><h2>Members</h2><p>Standard registered accounts without a qualified Investor position or another elevated operating role.</p></div></div><AdminUsers initialUsers={[]} refreshKey={refreshKey} segment="members"/></section></section>}
   {tab==="zpas"&&<section className="admin-section"><section className="admin-card admin-users-card"><div className="admin-card-head"><div><span className="muted">ZPA DIRECTORY</span><h2>ZPAs</h2><p>Active ZPA partner accounts. Lead ZPAs are shown separately and retain their personal ZPA identity.</p></div></div><AdminUsers initialUsers={[]} refreshKey={refreshKey} segment="zpas"/></section></section>}
   {tab==="lead-zpas"&&<section className="admin-section"><section className="admin-card admin-users-card"><div className="admin-card-head"><div><span className="muted">LEAD ZPA DIRECTORY</span><h2>Lead ZPAs</h2><p>Active team leaders with their existing ZPA identity and referral history preserved.</p></div></div><AdminUsers initialUsers={[]} refreshKey={refreshKey} segment="lead-zpas"/></section></section>}

   {tab==="risk"&&<AdminRisk/>} 
   {tab==="traders"&&<AdminTraders onSaved={load} refreshKey={refreshKey}/>}
   {tab==="zynth-trade"&&<AdminZynthTrade strategies={strategies} refreshKey={refreshKey} onSaved={load}/>} 
   {tab==="zpa"&&<AdminZpa refreshKey={refreshKey}/>} 

   {tab==="deposits"&&<section className="admin-section"><section className="admin-card"><div className="admin-card-head"><div><span className="muted">MONEY MOVEMENT</span><h2>Deposit operations</h2><p>Review and confirm incoming payment requests. Strategy-linked deposits activate an investment directly and never become spendable cash.</p></div><Link className="text-action" href="/admin/deposits">Open deposit queue <ChevronRight size={13}/></Link></div></section></section>}
   {tab==="withdrawals"&&<section className="admin-section"><section className="admin-card"><div className="admin-card-head"><div><span className="muted">MONEY MOVEMENT</span><h2>Withdrawal operations</h2><p>Existing withdrawal controls remain available while profit eligibility is enforced by the Vault layer.</p></div><Link className="text-action" href="/admin/withdrawals">Open queue <ChevronRight size={13}/></Link></div></section></section>}
   {tab==="redemptions"&&<section className="admin-section"><section className="admin-card"><div className="admin-card-head"><div><span className="muted">INVESTMENT LIQUIDITY</span><h2>Investor exits</h2><p>Redemptions are unit-based, NAV-priced and released only after the configured approval and delay rules.</p></div><Link className="text-action" href="/admin/redemptions">Open redemption control <ChevronRight size={13}/></Link></div></section></section>}

   {tab==="settings"&&<section className="admin-section"><section className="admin-card settings-card"><div className="admin-card-head"><div><span className="muted">INVESTMENT SYSTEM</span><h2>Investment & Vault controls</h2><p>Manage the investment engine, liquidity, transaction fees and daily settlement. Changes are audited.</p></div><span className="admin-count">CORE SETTINGS</span></div><AdminInvestmentSettings refreshKey={refreshKey}/></section></section>}
   {tab==="registration-security"&&<section className="admin-section"><section className="admin-card settings-card admin-registration-settings-card"><div className="admin-card-head"><div><span className="muted">ACCOUNT ACCESS & ABUSE PREVENTION</span><h2>Registration security</h2><p>Control human verification for new accounts and protect registration from automated abuse.</p></div><span className="admin-count">SECURITY</span></div><AdminRegistrationSecurity/></section></section>}
   {tab==="notifications"&&<AdminNotificationCenter initialTemplates={notificationTemplates} refreshKey={refreshKey}/>}
   {tab==="broadcasts"&&<AdminBroadcastCenter/>}
   {tab==="support"&&<AdminSupportCenter refreshKey={refreshKey}/>}
   {tab==="referrals"&&<AdminReferralCenter refreshKey={refreshKey}/>}
  </main>

  {preview&&<div className="settlement-modal-backdrop" role="presentation" onMouseDown={closePreview}><section className="settlement-modal settlement-modal-clean" role="dialog" aria-modal="true" aria-label="Settlement preview" onMouseDown={e=>e.stopPropagation()}>
   <header className="settlement-modal-head"><div><div className="settlement-preview-kicker"><span className="muted">SETTLEMENT REVIEW</span><span className="settlement-pending-label">PENDING</span></div><h2>{preview.strategy?.name}</h2><p>{new Date(preview.report?.report_date).toLocaleDateString("en-NG",{day:"numeric",month:"long",year:"numeric"})} · {preview.trader?.name||preview.trader?.email||"Trader"}</p></div><button className="icon-button" onClick={closePreview} aria-label="Close preview"><X size={17}/></button></header>
   <div className="settlement-summary-grid settlement-summary-clean">
    <div><span>Reported P&amp;L</span><b>{money(preview.report?.trading_pnl)}</b></div><div><span>Daily return</span><b>{pct(preview.report?.return_pct)}</b></div><div><span>Closing balance</span><b>{money(preview.report?.closing_balance)}</b></div>
   </div>
   <div className="settlement-flow settlement-flow-clean"><div><span>Opening balance</span><b>{money(preview.report?.opening_balance)}</b></div><ChevronRight size={16}/><div><span>Closing balance</span><b>{money(preview.report?.closing_balance)}</b></div></div>
   {(Number(preview.report?.external_deposit||0)!==0||Number(preview.report?.external_withdrawal||0)!==0)&&<div className="settlement-cash-flows"><span>External cash flows</span>{Number(preview.report?.external_deposit||0)!==0&&<b>Deposits {money(preview.report.external_deposit)}</b>}{Number(preview.report?.external_withdrawal||0)!==0&&<b>Withdrawals {money(preview.report.external_withdrawal)}</b>}</div>}
   <section className="settlement-nav-impact"><div className="settlement-clean-section-head"><span>STRATEGY NAV</span><small>Calculated from this report</small></div><div className="settlement-nav-line"><div><small>Before</small><b>{Number(preview.strategy?.nav_before||0).toFixed(6)}</b></div><ChevronRight size={15}/><div><small>After</small><b>{Number(preview.strategy?.nav_after||0).toFixed(6)}</b></div></div></section>
   <section className="settlement-impact settlement-impact-clean"><div><span>Investor value before</span><b>{money(preview.investor_value_before)}</b></div><div><span>Investor value after</span><b>{money(preview.investor_value_after)}</b></div><div><span>Net investor change</span><b>{money(preview.investor_value_change)}</b></div></section>
   <div className="settlement-review-flags"><span className={preview.report?.positions_flat?"is-clear":"is-review"}>{preview.report?.positions_flat?"Positions flat":"Open positions"}</span><span>{preview.investors?.length||0} active investor positions</span></div>
   {preview.report?.note&&<details className="settlement-note settlement-note-clean"><summary>Trader note</summary><p>{preview.report.note}</p></details>}
   <footer className="settlement-modal-actions"><button className="ghost" onClick={closePreview}>Close</button><button className="reject" disabled={busy===preview.report?.id} onClick={()=>{closePreview();act(preview.report.id,"reject")}}><XCircle size={14}/> Reject</button><button className="approve" disabled={busy===preview.report?.id} onClick={()=>{closePreview();act(preview.report.id,"confirm")}}><CheckCircle2 size={14}/> Confirm settlement</button></footer>
  </section></div>}
 </div>
}