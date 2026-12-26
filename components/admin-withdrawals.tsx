"use client";

import "./admin-withdrawals.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowDownToLine, CheckCircle2, Clock3, Copy, Eye, LoaderCircle, RefreshCw, Search, ShieldCheck, Wallet, XCircle, ChevronDown } from "lucide-react";

type Withdrawal = {
  id: string; full_name?: string | null; email?: string | null; reference?: string | null;
  gross_amount?: number | string | null; fee_amount?: number | string | null; net_amount?: number | string | null;
  withdrawal_source?: string | null; bank_name?: string | null; account_name?: string | null; account_number?: string | null;
  status?: string | null; age_hours?: number | string | null; created_at?: string | null;
};
const money = (n: unknown) => "₦" + Number(n || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const labels: Record<string,string> = { pending:"Pending", under_review:"Under review", processing:"Processing", paid:"Paid", rejected:"Rejected", cancelled:"Cancelled", failed:"Failed" };
const label = (s?: string | null) => labels[String(s || "").toLowerCase()] || String(s || "Unknown").replace(/_/g," ");
const source = (s?: string | null) => ({wallet:"Available cash",profit:"Vault profit",zpa:"ZPA earnings",combined:"Combined balances"} as Record<string,string>)[String(s || "")] || s || "Wallet";
const date = (s?: string | null) => s ? new Date(s).toLocaleString("en-NG",{dateStyle:"medium",timeStyle:"short"}) : "Date unavailable";

export default function AdminWithdrawals() {
  const [rows,setRows] = useState<Withdrawal[]>([]);
  const [busy,setBusy] = useState("");
  const [notice,setNotice] = useState<{type:"success"|"error";text:string}|null>(null);
  const [selected,setSelected] = useState<Withdrawal|null>(null);
  const [reason,setReason] = useState("");
  const [query,setQuery] = useState("");
  const [filter,setFilter] = useState("open");
  const [refreshing,setRefreshing] = useState(false);
  const [copied,setCopied] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch("/api/admin/withdrawals",{cache:"no-store"});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load withdrawal queue.");
      setRows(Array.isArray(data.withdrawals) ? data.withdrawals : []);
      setNotice(null);
    } catch (error) {
      setNotice({type:"error",text:error instanceof Error ? error.message : "Unable to load withdrawal queue."});
    } finally { setRefreshing(false); }
  },[]);
  useEffect(()=>{ void load(); },[load]);

  const pending = rows.filter(r=>r.status==="pending");
  const review = rows.filter(r=>r.status==="under_review");
  const processing = rows.filter(r=>r.status==="processing");
  const pendingValue = pending.reduce((sum,r)=>sum+Number(r.gross_amount||0),0);
  const filtered = useMemo(()=>rows.filter(r=>{
    const status=String(r.status||"").toLowerCase();
    const open=["pending","under_review","processing"].includes(status);
    const matchFilter=filter==="all" || (filter==="open" ? open : status===filter);
    const needle=query.trim().toLowerCase();
    const matchQuery=!needle || [r.full_name,r.email,r.reference,r.bank_name,r.account_name,r.account_number,r.withdrawal_source].some(v=>String(v||"").toLowerCase().includes(needle));
    return matchFilter && matchQuery;
  }),[rows,filter,query]);

  async function copy(value?:string|null) {
    if(!value)return;
    try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(()=>setCopied(false),1600); }
    catch { setNotice({type:"error",text:"Clipboard access is unavailable on this device."}); }
  }
  async function act(id:string,action:string) {
    if(action==="reject"&&!reason.trim()){setNotice({type:"error",text:"Enter a rejection reason before rejecting this request."});return;}
    setBusy(id+action);setNotice(null);
    try {
      const response=await fetch("/api/admin/withdrawals/action",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({withdrawalId:id,action,reason:reason.trim()||null})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||"Action failed.");
      setNotice({type:"success",text:"Withdrawal "+(label(data.status)||"updated").toLowerCase()+" successfully."});
      setSelected(null);setReason("");await load();
    } catch(error) { setNotice({type:"error",text:error instanceof Error?error.message:"Unable to complete withdrawal action."}); }
    finally {setBusy("");}
  }

  return <main className="admin-main withdrawals-page">
    <header className="admin-topbar withdrawals-topbar">
      <div><div className="withdrawals-eyebrow"><span className="eyebrow">ZYNTH / ADMIN / MONEY MOVEMENT</span><span className="withdrawals-live"><i/> OPERATIONS</span></div><h1>Withdrawals</h1><p>Review payout requests, verify beneficiary details and track every outgoing movement.</p></div>
      <div className="withdrawals-head-actions"><button className="withdrawals-refresh" onClick={()=>void load()} disabled={refreshing}><RefreshCw size={15} className={refreshing?"withdrawals-spin":""}/>{refreshing?"Refreshing…":"Refresh queue"}</button><Link href="/admin" className="fund-btn secondary-dark"><ArrowLeft size={16}/> Admin</Link></div>
    </header>

    <section className="withdrawals-intro"><span className="withdrawals-intro-icon"><ShieldCheck size={21}/></span><div><b>Controlled payout operations</b><p>Reserved funds stay unavailable while a request is open. Confirm a payout only after funds have actually been sent to the saved destination.</p></div><span className="withdrawals-secure">AUDIT-TRACKED</span></section>
    {notice&&<div className={"withdrawals-notice "+notice.type} role="status">{notice.text}</div>}

    <section className="withdrawals-metrics" aria-label="Withdrawal summary">
      <article className="withdrawals-metric attention"><span className="withdrawals-metric-icon"><Clock3 size={17}/></span><small>Pending requests</small><strong>{pending.length}</strong><span>Awaiting first review</span></article>
      <article className="withdrawals-metric"><span className="withdrawals-metric-icon"><Wallet size={17}/></span><small>Pending value</small><strong>{money(pendingValue)}</strong><span>Gross amount reserved</span></article>
      <article className="withdrawals-metric"><span className="withdrawals-metric-icon"><Eye size={17}/></span><small>Under review</small><strong>{review.length}</strong><span>Being checked by admin</span></article>
      <article className="withdrawals-metric"><span className="withdrawals-metric-icon"><LoaderCircle size={17}/></span><small>Processing</small><strong>{processing.length}</strong><span>Payout in progress</span></article>
    </section>

    <section className="admin-card withdrawals-queue">
      <div className="withdrawals-queue-heading"><div><span className="muted">OUTGOING FUNDS</span><h2>Payout queue</h2><p>Search requests, inspect payout details and take controlled actions.</p></div><span className="withdrawals-open-pill"><i/>{pending.length+review.length+processing.length} open</span></div>
      <div className="withdrawals-toolbar"><label className="withdrawals-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name, reference, bank, account…"/></label><label className="withdrawals-filter"><span className="sr-only">Filter withdrawals</span><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="open">Open requests</option><option value="all">All statuses</option><option value="pending">Pending</option><option value="under_review">Under review</option><option value="processing">Processing</option><option value="paid">Paid</option><option value="rejected">Rejected</option><option value="cancelled">Cancelled</option><option value="failed">Failed</option></select><ChevronDown size={14}/></label><span className="withdrawals-result-count">{filtered.length} of {rows.length} records</span></div>
      <div className="withdrawals-list">
        {filtered.map(w=>{const status=String(w.status||"unknown").toLowerCase();const open=["pending","under_review","processing"].includes(status);return <article className="withdrawal-item" key={w.id}>
          <div className="withdrawal-item-main"><span className={"withdrawal-avatar "+(open?"open":"")}><ArrowDownToLine size={17}/></span><div className="withdrawal-details">
            <div className="withdrawal-person-line"><strong>{w.full_name||w.email||"Investor"}</strong><span className={"withdrawal-status "+status}>{label(status)}</span></div>
            <div className="withdrawal-amount">{money(w.net_amount)} <small>net payout</small></div>
            <div className="withdrawal-meta">{w.email||"Email unavailable"} · {date(w.created_at)}</div>
            <div className="withdrawal-ref"><span>Reference</span><code>{w.reference||"Not provided"}</code>{w.reference&&<button onClick={()=>void copy(w.reference)} aria-label="Copy withdrawal reference"><Copy size={13}/></button>}</div>
            <div className="withdrawal-context"><span>{source(w.withdrawal_source)}</span><b>{w.bank_name||"Bank unavailable"} · ••••{String(w.account_number||"").slice(-4)}</b></div>
          </div></div>
          <div className="withdrawal-item-actions"><button className="withdrawal-review" onClick={()=>{setSelected(w);setReason("");}}><Eye size={14}/> Review details</button>{open?<span className="withdrawal-age">{Number(w.age_hours||0).toFixed(1)}h in queue</span>:<span className="withdrawal-locked"><ShieldCheck size={13}/> Closed</span>}</div>
        </article>})}
        {!filtered.length&&<div className="withdrawals-empty"><span><Search size={21}/></span><b>{rows.length?"No matching withdrawals":"No withdrawal requests yet"}</b><p>{rows.length?"Adjust your search or status filter.":"New outgoing requests will appear here."}</p></div>}
      </div>
      <footer className="withdrawals-footer"><ShieldCheck size={14}/><span>All payout decisions use the existing secured withdrawal action workflow and audit trail.</span><Link href="/admin">Admin overview <ArrowLeft size={12}/></Link></footer>
    </section>

    {selected&&<div className="withdrawal-modal-backdrop" onMouseDown={()=>setSelected(null)}><section className="withdrawal-modal" onMouseDown={e=>e.stopPropagation()}>
      <header className="withdrawal-modal-head"><div><span className="muted">WITHDRAWAL REVIEW</span><h2>{selected.reference||"Payout request"}</h2><p>{selected.full_name||selected.email} · {source(selected.withdrawal_source)}</p></div><button className="withdrawal-close" onClick={()=>setSelected(null)} aria-label="Close review"><XCircle size={18}/></button></header>
      <div className="withdrawal-modal-total"><span>Net payout</span><strong>{money(selected.net_amount)}</strong><span className={"withdrawal-status "+String(selected.status||"")}>{label(selected.status)}</span></div>
      <div className="withdrawal-breakdown"><div><span>Gross requested</span><b>{money(selected.gross_amount)}</b></div><div><span>Processing fee</span><b>{money(selected.fee_amount)}</b></div><div><span>Net to beneficiary</span><b>{money(selected.net_amount)}</b></div><div><span>Request age</span><b>{Number(selected.age_hours||0).toFixed(1)} hours</b></div></div>
      <div className="withdrawal-destination"><span className="muted">PAYOUT DESTINATION SNAPSHOT</span><div><small>Bank</small><b>{selected.bank_name||"Not provided"}</b></div><div><small>Account name</small><b>{selected.account_name||"Not provided"}</b></div><div><small>Account number</small><b className="withdrawal-account"><code>{selected.account_number||"Not provided"}</code>{selected.account_number&&<button onClick={()=>void copy(String(selected.account_number))}><Copy size={12}/>{copied?"Copied":"Copy"}</button>}</b></div><div><small>Submitted</small><b>{date(selected.created_at)}</b></div></div>
      {["pending","under_review"].includes(String(selected.status))&&<><label className="withdrawal-reason-label">REJECTION REASON <span>Required only when rejecting</span></label><textarea className="withdrawal-reason" value={reason} onChange={e=>setReason(e.target.value)} placeholder="Add a clear reason. It will be recorded in the audit trail…"/><div className="withdrawal-modal-actions"><button className="withdrawal-secondary" onClick={()=>setSelected(null)}>Close</button>{selected.status==="pending"&&<button className="withdrawal-review-action" disabled={!!busy} onClick={()=>void act(selected.id,"review")}><Eye size={14}/> Mark reviewed</button>}<button className="withdrawal-reject" disabled={!!busy} onClick={()=>void act(selected.id,"reject")}><XCircle size={14}/> Reject</button><button className="withdrawal-approve" disabled={!!busy} onClick={()=>void act(selected.id,"processing")}><LoaderCircle size={14}/> Mark processing</button></div></>}
      {selected.status==="processing"&&<div className="withdrawal-modal-actions"><button className="withdrawal-secondary" onClick={()=>setSelected(null)}>Close</button><button className="withdrawal-approve" disabled={!!busy} onClick={()=>void act(selected.id,"paid")}><CheckCircle2 size={14}/> Confirm payout sent</button></div>}
      {!["pending","under_review","processing"].includes(String(selected.status))&&<div className="withdrawal-modal-actions"><button className="withdrawal-secondary" onClick={()=>setSelected(null)}>Close</button></div>}
    </section></div>}
  </main>;
}
