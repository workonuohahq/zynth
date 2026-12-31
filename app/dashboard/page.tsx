"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BarChart3, CandlestickChart, ChevronRight, Gift, ShieldCheck, Target, TrendingUp, UsersRound, WalletCards } from "lucide-react"
import DashboardShowcase from "@/components/dashboard-showcase";
import ZynthLoadingScreen from "@/components/zynth-loading-screen";

const money=(n:any)=>"₦"+Number(n||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});

export default function DashboardPage(){
  const [data,setData]=useState<any>({profile:null,roles:[],investments:[],transactions:[],summary:{}});
  const [loading,setLoading]=useState(true);
  useEffect(()=>{ fetch("/api/account/dashboard",{cache:"no-store"}).then(async r=>{if(!r.ok)throw new Error("Unable to load dashboard.");return r.json();}).then(setData).catch(()=>{}).finally(()=>setLoading(false)); },[]);
  const p=data.summary||{};
  const name=data.profile?.full_name?.split(" ")[0]||"there";
  const roles: string[] = Array.isArray(data.roles) ? data.roles : [];
  // ZPA is a distinct acquisition role and takes precedence over personal Investor referrals.
  const isZpa = roles.includes("zpa");
  const canUsePersonalReferrals = roles.includes("investor") && !isZpa;
  if(loading)return <section className="dashboard-content"><ZynthLoadingScreen compact /></section>;

  return <section className="dashboard-content">
    <header className="dashboard-header premium-header"><div><div className="eyebrow-row"><span className="eyebrow">ZYNTH / PORTFOLIO</span><span className="live-dot"><i/> LIVE ACCOUNT</span></div><h1>Welcome back, {name}.</h1><p>Your portfolio follows confirmed strategy performance — not fixed promises.</p></div><div className="header-actions"><Link className="fund-btn" href="/dashboard/investments"><TrendingUp size={17}/> Explore strategies</Link><Link className="fund-btn secondary-dark" href="/dashboard/withdraw">Withdraw</Link></div></header>
    <DashboardShowcase />
    <section className="wealth-hero"><div className="wealth-main"><div className="wealth-label"><span>Total portfolio value</span><span className="secure-chip"><ShieldCheck size={13}/> NAV based</span></div><strong>{money(Number(p.cash||0)+Number(p.invested||0))}</strong><div className="wealth-breakdown"><span><i className="dot available"/> Cash {money(p.cash)}</span><span><i className="dot locked"/> Allocated {money(p.invested)}</span></div></div><div className="wealth-side"><div><span>Total P&L</span><b>{money(p.profit)}</b></div><Link href="/dashboard/vaults">Open Vault <ArrowUpRight size={14}/></Link></div></section>
    <section className="quick-actions dashboard-priority-actions dashboard-referral-only">{canUsePersonalReferrals&&<Link href="/dashboard/referrals" className="quick-action"><span className="qa-icon gold"><Gift size={17}/></span><span><b>Referrals</b><small>Invite trusted people to ZYNTH</small></span><ChevronRight size={16}/></Link>}{roles.includes("zpa")&&<Link href="/dashboard/zpa" className="quick-action"><span className="qa-icon gold"><Target size={17}/></span><span><b>ZPA</b><small>Manage your ZPA acquisition identity</small></span><ChevronRight size={16}/></Link>}{roles.includes("lead_zpa")&&<Link href="/dashboard/lead-zpa" className="quick-action"><span className="qa-icon gold"><UsersRound size={17}/></span><span><b>Lead ZPA</b><small>Manage your assigned ZPA team</small></span><ChevronRight size={16}/></Link>}{roles.includes("trader")&&<Link href="/trader" className="quick-action"><span className="qa-icon gold"><CandlestickChart size={17}/></span><span><b>Trader</b><small>Open your Trader workspace</small></span><ChevronRight size={16}/></Link>}</section>
    <div className="dashboard-grid"><section className="panel portfolio-panel"><div className="panel-head"><div><span className="muted">ACTIVE ALLOCATIONS</span><h2>Your strategies</h2></div><Link className="text-action" href="/dashboard/investments">View strategies <ArrowUpRight size={14}/></Link></div>{data.investments?.length?<div className="vault-cards">{data.investments.map((i:any)=><div className="vault-card" key={i.id}><div className="vault-card-top"><span className="status-badge"><i/> ACTIVE</span><span>{i.zynth_strategies?.name||"Strategy"}</span></div><div className="vault-card-amount">{money(i.current_value)}</div><div className="vault-card-meta"><span>Units <b>{Number(i.units).toFixed(4)}</b></span><span>NAV <b>{Number(i.zynth_strategies?.nav||0).toFixed(6)}</b></span></div></div>)}</div>:<div className="premium-empty"><div className="empty-icon"><TrendingUp size={21}/></div><h3>Your portfolio starts here</h3><p>Fund your available cash and choose a strategy. Your position value will move with confirmed daily settlement.</p><Link className="primary" href="/dashboard/investments">Explore strategies <ArrowUpRight size={15}/></Link></div>}</section>
    </div>
    <section className="panel activity-panel"><div className="panel-head"><div><span className="muted">RECENT ACTIVITY</span><h2>Latest movements</h2></div><Link className="text-action" href="/dashboard/transactions">Full activity <ArrowUpRight size={14}/></Link></div><div className="activity-list">{(data.transactions||[]).slice(0,3).map((t:any)=><div className="activity-row" key={t.id}><span className="activity-icon neutral"><BarChart3 size={16}/></span><span className="activity-info"><b>{String(t.type).replaceAll("_"," ").replace(/\binvestments?\b/gi, word => word.toLowerCase().endsWith("s") ? (word[0]===word[0].toUpperCase()?"Allocations":"allocations") : (word[0]===word[0].toUpperCase()?"Allocation":"allocation"))}</b><small>{new Date(t.created_at).toLocaleDateString("en-NG")} · {t.status}</small></span><strong>{money(t.amount)}</strong></div>)}{!data.transactions?.length&&<div className="activity-empty"><WalletCards size={18}/><span>No activity yet.</span></div>}</div></section>
  </section>;
}