"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Clock3, Download, FileText, RefreshCw, Search, ShieldCheck, WalletCards, X } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Row={id:string;type:string;amount:number;status:string;created_at:string;reference:string|null;metadata?:Record<string,any>|null};
type Kind="all"|"deposit"|"withdrawal"|"allocation"|"other";
const money=(v:unknown)=>`₦${Number(v||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const label=(type:string,metadata?:Record<string,any>|null)=>type==="deposit"&&(metadata?.auto_vault===true||metadata?.source==="deposit_confirmation")?"Vault funded":type.replaceAll("_"," ").replace(/\\binvestments?\\b/gi,word=>word.toLowerCase().endsWith("s")?"allocations":"allocation");
const dateLabel=(value:string)=>new Date(value).toLocaleString("en-NG",{dateStyle:"medium",timeStyle:"short"});
const isPositive=(type:string)=>["deposit","cycle_payout","zpa_commission"].includes(type);

export default function TransactionsPage(){
 const [rows,setRows]=useState<Row[]>([]),[loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false),[busy,setBusy]=useState(""),[pdfBusy,setPdfBusy]=useState(false),[message,setMessage]=useState("");
 const [query,setQuery]=useState(""),[kind,setKind]=useState<Kind>("all"),[status,setStatus]=useState("all");

 const load=useCallback(async(showRefresh=false)=>{
   if(showRefresh)setRefreshing(true);else setLoading(true);
   try{
     const supabase=createSupabaseBrowserClient();
     const {data:{user}}=await supabase.auth.getUser();
     if(!user){setRows([]);return;}
     const {data,error}=await supabase.from("transactions").select("id,type,amount,status,created_at,reference,metadata").eq("user_id",user.id).order("created_at",{ascending:false}).limit(100);
     if(error)throw error;
     setRows((data||[]) as Row[]);
   }catch{setMessage("Activity could not be refreshed. Please try again.");}
   finally{setLoading(false);setRefreshing(false);}
 },[]);
 useEffect(()=>{void load();},[load]);

 const filtered=useMemo(()=>rows.filter(r=>{
   const type=r.type.toLowerCase();
   const matchesKind=kind==="all"||(kind==="deposit"&&type==="deposit")||(kind==="withdrawal"&&type==="withdrawal")||(kind==="allocation"&&/investment|allocation|cycle_payout/.test(type))||(kind==="other"&&!["deposit","withdrawal"].includes(type)&&!/investment|allocation|cycle_payout/.test(type));
   const matchesStatus=status==="all"||r.status.toLowerCase()===status;
   const term=query.trim().toLowerCase();
   const matchesQuery=!term||[label(r.type,r.metadata),r.reference||"",r.status,r.type].join(" ").toLowerCase().includes(term);
   return matchesKind&&matchesStatus&&matchesQuery;
 }),[rows,kind,status,query]);
 const pendingCount=rows.filter(r=>r.status==="pending").length;
 const completedCount=rows.filter(r=>r.status==="completed").length;

 async function downloadHistoryPdf(){
   setPdfBusy(true);setMessage("");
   try{
     const supabase=createSupabaseBrowserClient();
     const {data:{session}}=await supabase.auth.getSession();
     const headers:Record<string,string>={accept:"application/pdf"};
     if(session?.access_token)headers.authorization="Bearer "+session.access_token;
     const r=await fetch("/api/transactions/history-pdf",{method:"GET",headers,credentials:"include",cache:"no-store"});
     const contentType=r.headers.get("content-type")||"";
     if(!r.ok||!contentType.toLowerCase().includes("application/pdf")){
       let detail="Unable to download transaction history.";
       try{const d=await r.json();if(d?.error)detail=d.error;}catch{}
       throw new Error(detail);
     }
     const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");
     a.href=url;a.download="zynth-transaction-history-"+new Date().toISOString().slice(0,10)+".pdf";document.body.appendChild(a);a.click();a.remove();
     window.setTimeout(()=>URL.revokeObjectURL(url),1000);setMessage("Transaction history PDF downloaded.");
   }catch(error){setMessage(error instanceof Error?error.message:"Unable to download transaction history.");}
   finally{setPdfBusy(false);}
 }
 async function cancelDeposit(id:string){
   if(!confirm("Cancel this pending deposit request? You can start a new request afterwards."))return;
   setBusy(id);setMessage("");
   try{const r=await fetch("/api/deposits/cancel",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({depositId:id})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Unable to cancel request.");setMessage("Deposit request cancelled.");await load(true);}
   catch(error){setMessage(error instanceof Error?error.message:"Unable to cancel request.");}
   finally{setBusy("");}
 }
 async function cancelWithdrawal(id:string){
   if(!confirm("Cancel this pending withdrawal? The reserved funds will be returned to your available balance."))return;
   setBusy(id);setMessage("");
   try{const r=await fetch("/api/withdrawals/cancel",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({withdrawalId:id})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Unable to cancel request.");setMessage("Withdrawal cancelled and funds returned.");await load(true);}
   catch(error){setMessage(error instanceof Error?error.message:"Unable to cancel request.");}
   finally{setBusy("");}
 }

 return <section className="dashboard-content zactivity">
  <style jsx>{`
   .zactivity{--za-gold:#c9a86a;--za-line:var(--theme-border);--za-muted:var(--theme-muted);--za-surface:var(--theme-surface);--za-raised:var(--theme-raised);min-width:0}
   .za-head{display:flex;align-items:flex-end;justify-content:space-between;gap:18px;margin-bottom:22px}
   .za-head h1{font-size:clamp(27px,4vw,39px);letter-spacing:-.055em;margin:7px 0 6px}
   .za-head p{margin:0;color:var(--za-muted);font-size:12px;line-height:1.6}
   .za-head-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
   .za-button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:38px;padding:9px 12px;border:1px solid var(--za-line);border-radius:10px;background:var(--za-surface);color:var(--theme-text);font-size:10px;font-weight:800;text-decoration:none;cursor:pointer}
   .za-button.gold{background:linear-gradient(135deg,#d7bd83,#b99558);border-color:#b99558;color:#211a10}
   .za-button:disabled{opacity:.55;cursor:wait}
   .za-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:15px}
   .za-stat{display:flex;align-items:center;gap:11px;min-width:0;padding:14px;border:1px solid var(--za-line);border-radius:14px;background:var(--za-surface)}
   .za-stat-icon{display:grid;place-items:center;flex:none;width:36px;height:36px;border-radius:11px;background:var(--theme-accent-soft);color:var(--za-gold)}
   .za-stat span,.za-stat b{display:block;min-width:0}
   .za-stat span{color:var(--za-muted);font-size:9px;font-weight:700}
   .za-stat b{margin-top:4px;color:var(--theme-text);font-size:18px;letter-spacing:-.035em;font-variant-numeric:tabular-nums}
   .za-ledger{padding:clamp(14px,2.2vw,22px);border:1px solid var(--za-line);border-radius:17px;background:var(--za-surface);min-width:0}
   .za-ledger-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px}
   .za-ledger-head h2{margin:5px 0 0;font-size:17px;letter-spacing:-.035em}
   .za-ledger-tools{display:flex;align-items:center;gap:8px}
   .za-filters{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;margin-bottom:14px}
   .za-search{display:flex;align-items:center;gap:9px;min-width:0;min-height:41px;padding:0 12px;border:1px solid var(--za-line);border-radius:10px;background:var(--theme-input,var(--za-raised));color:var(--za-muted)}
   .za-search input{width:100%;min-width:0;border:0;outline:0;background:transparent;color:var(--theme-text);font:inherit;font-size:11px}
   .za-search input::placeholder{color:var(--za-muted)}
   .za-select{min-width:126px;padding:0 11px;border:1px solid var(--za-line);border-radius:10px;background:var(--za-raised);color:var(--theme-text);font:inherit;font-size:10px}
   .za-tabs{display:flex;gap:6px;overflow-x:auto;padding:1px 0 12px;scrollbar-width:thin}
   .za-tab{flex:none;min-height:31px;padding:7px 11px;border:1px solid var(--za-line);border-radius:999px;background:transparent;color:var(--za-muted);font-size:9px;font-weight:800;cursor:pointer}
   .za-tab.active{border-color:rgba(201,168,106,.55);background:var(--theme-accent-soft);color:var(--theme-text)}
   .za-list{display:grid;gap:8px}
   .za-row{display:grid;grid-template-columns:39px minmax(0,1fr) auto;align-items:center;gap:12px;min-width:0;padding:13px;border:1px solid var(--za-line);border-radius:12px;background:var(--za-raised);transition:border-color .16s ease,transform .16s ease}
   .za-row:hover{border-color:rgba(201,168,106,.42);transform:translateY(-1px)}
   .za-row-icon{display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:rgba(201,168,106,.12);color:var(--za-gold)}
   .za-row-icon.out{background:rgba(148,163,184,.12);color:var(--za-muted)}
   .za-copy{min-width:0}
   .za-copy b,.za-copy small{display:block;overflow-wrap:anywhere}
   .za-copy b{color:var(--theme-text);font-size:11px;font-weight:850;text-transform:capitalize}
   .za-copy small{margin-top:4px;color:var(--za-muted);font-size:9px;line-height:1.5}
   .za-ref{opacity:.8}
   .za-amount{text-align:right;min-width:0}
   .za-amount b{display:block;color:var(--theme-text);font-size:12px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
   .za-amount b.positive{color:#48a879}
   .za-status{display:inline-flex;margin-top:5px;padding:4px 7px;border-radius:999px;background:rgba(148,163,184,.12);color:var(--za-muted);font-size:8px;font-weight:850;text-transform:uppercase;letter-spacing:.05em}
   .za-status.complete{background:rgba(65,157,103,.12);color:#48a879}
   .za-status.pending{background:rgba(201,168,106,.14);color:var(--za-gold)}
   .za-status.failed{background:rgba(194,82,82,.12);color:#d87979}
   .za-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:9px}
   .za-action{display:inline-flex;align-items:center;gap:5px;min-height:29px;padding:6px 9px;border:1px solid var(--za-line);border-radius:8px;background:var(--za-surface);color:var(--theme-text);font-size:9px;font-weight:800;text-decoration:none;cursor:pointer}
   .za-action.danger{border-color:transparent;background:transparent;color:#d87979}
   .za-action:disabled{opacity:.55}
   .za-empty{display:grid;justify-items:center;gap:8px;padding:42px 16px;border:1px dashed var(--za-line);border-radius:12px;color:var(--za-muted);text-align:center}
   .za-empty b{color:var(--theme-text);font-size:12px}
   .za-empty span{font-size:10px;line-height:1.6}
   .za-message{margin-bottom:13px;padding:11px 13px;border:1px solid var(--za-line);border-radius:10px;background:var(--za-raised);color:var(--theme-text);font-size:10px;line-height:1.5}
   @media(max-width:620px){.za-head{align-items:flex-start;flex-direction:column}.za-head-actions{width:100%}.za-head-actions .za-button{flex:1}.za-stats{gap:7px}.za-stat{align-items:flex-start;flex-direction:column;gap:7px;padding:10px}.za-stat-icon{width:30px;height:30px}.za-stat b{font-size:16px}.za-ledger-head{align-items:flex-start}.za-filters{grid-template-columns:1fr}.za-select{min-height:40px}.za-row{grid-template-columns:34px minmax(0,1fr);gap:9px;padding:11px}.za-row-icon{width:33px;height:33px}.za-amount{grid-column:2;display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:left}.za-amount .za-status{margin:0}.za-amount b{font-size:11px}.za-copy b{font-size:10px}.za-copy small{font-size:8px}}
   @media(max-width:360px){.za-stats{grid-template-columns:repeat(3,minmax(0,1fr))}.za-stat span{font-size:8px}.za-stat b{font-size:14px}.za-ledger{padding:12px}.za-ledger-head h2{font-size:15px}.za-button{padding:8px;font-size:9px}}
   @media(prefers-reduced-motion:reduce){.za-row,.za-tab{transition:none}}
   html[data-theme="light"] .za-ledger,html[data-theme="light"] .za-stat{background:var(--theme-surface);border-color:var(--theme-border)}
   html[data-theme="light"] .za-row{background:var(--theme-raised);border-color:var(--theme-border)}
   html[data-theme="light"] .za-search{background:var(--theme-raised);border-color:var(--theme-border)}
   html[data-theme="light"] .za-select{background:var(--theme-raised);border-color:var(--theme-border);color:var(--theme-text)}
   html[data-theme="light"] .za-copy b,html[data-theme="light"] .za-amount b,html[data-theme="light"] .za-stat b{color:var(--theme-text)}
  `}</style>
  <header className="za-head"><div><span className="eyebrow">ZYNTH / ACTIVITY</span><h1>Your activity.</h1><p>A clear view of your deposits, withdrawals and account movements.</p></div><div className="za-head-actions"><button className="za-button" type="button" onClick={()=>void load(true)} disabled={refreshing}><RefreshCw size={14} className={refreshing?"animate-spin":""}/>{refreshing?"Refreshing":"Refresh"}</button><Link className="za-button gold" href="/dashboard/vaults">Open vault <ChevronRight size={14}/></Link></div></header>
  {message&&<div className="za-message" role="status">{message}</div>}
  <section className="za-stats" aria-label="Activity overview"><div className="za-stat"><span className="za-stat-icon"><FileText size={16}/></span><div><span>Records loaded</span><b>{rows.length}</b></div></div><div className="za-stat"><span className="za-stat-icon"><Clock3 size={16}/></span><div><span>Pending requests</span><b>{pendingCount}</b></div></div><div className="za-stat"><span className="za-stat-icon"><ShieldCheck size={16}/></span><div><span>Completed</span><b>{completedCount}</b></div></div></section>
  <section className="za-ledger"><div className="za-ledger-head"><div><span className="muted">ACCOUNT LEDGER</span><h2>Activity history</h2></div><div className="za-ledger-tools"><button type="button" className="za-button" onClick={downloadHistoryPdf} disabled={pdfBusy}><Download size={14}/>{pdfBusy?"Preparing…":"Export PDF"}</button><WalletCards size={18} color="var(--za-gold)"/></div></div>
   <div className="za-filters"><label className="za-search"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search activity or reference…" aria-label="Search activity"/></label><select className="za-select" value={status} onChange={e=>setStatus(e.target.value)} aria-label="Filter by status"><option value="all">All statuses</option><option value="completed">Completed</option><option value="pending">Pending</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option></select></div>
   <div className="za-tabs" role="group" aria-label="Filter activity type">{([{id:"all",name:"All activity"},{id:"deposit",name:"Deposits"},{id:"withdrawal",name:"Withdrawals"},{id:"allocation",name:"Allocations"},{id:"other",name:"Other"}] as {id:Kind;name:string}[]).map(tab=><button key={tab.id} type="button" className={kind===tab.id?"za-tab active":"za-tab"} aria-pressed={kind===tab.id} onClick={()=>setKind(tab.id)}>{tab.name}</button>)}</div>
   {loading?<div className="za-empty"><Clock3 size={20}/><b>Loading your activity</b><span>Your latest account movements will appear here.</span></div>:filtered.length?<div className="za-list">{filtered.map(r=>{
     const positive=isPositive(r.type),pending=r.status==="pending",isDeposit=r.type==="deposit",isWithdrawal=r.type==="withdrawal";
     const depositId=String(r.metadata?.deposit_request_id||""),withdrawalRequestId=String(r.metadata?.withdrawal_request_id||"");
     const crypto=isDeposit&&(r.metadata?.method==="crypto"||String(r.metadata?.source||"").includes("crypto"));
     return <article className="za-row" key={r.id}>
      <span className={`za-row-icon ${positive?"":"out"}`}>{positive?<ArrowDownLeft size={17}/>:<ArrowUpRight size={17}/>}</span>
      <div className="za-copy"><b>{label(r.type,r.metadata)}</b><small>{dateLabel(r.created_at)}{r.reference&&<span className="za-ref"> · Ref: {r.reference}</span>}</small>
       {pending&&<div className="za-actions">
        {isDeposit&&depositId&&<Link className="za-action" href={crypto?`/dashboard/crypto-payment/${depositId}`:`/dashboard/deposit/${depositId}`}>{crypto?"Continue crypto payment":"Payment details"} <ChevronRight size={12}/></Link>}
        {isDeposit&&depositId&&<button className="za-action danger" type="button" onClick={()=>void cancelDeposit(depositId)} disabled={busy===depositId}>{busy===depositId?"Cancelling…":<><X size={12}/> Cancel</>}</button>}
        {isWithdrawal&&withdrawalRequestId&&<Link className="za-action" href={`/dashboard/withdrawal/${withdrawalRequestId}`}>Track <ChevronRight size={12}/></Link>}
        {isWithdrawal&&withdrawalRequestId&&<button className="za-action danger" type="button" onClick={()=>void cancelWithdrawal(withdrawalRequestId)} disabled={busy===withdrawalRequestId}>{busy===withdrawalRequestId?"Cancelling…":<><X size={12}/> Cancel request</>}</button>}
       </div>}
      </div>
      <div className="za-amount"><b className={positive?"positive":""}>{positive?"+":"−"}{money(r.amount)}</b><span className={`za-status ${r.status==="completed"?"complete":r.status==="pending"?"pending":r.status==="failed"?"failed":""}`}>{r.status}</span></div>
     </article>;
   })}</div>:<div className="za-empty"><Search size={20}/><b>{rows.length?"No matching activity":"No account activity yet"}</b><span>{rows.length?"Try changing your search or filters.":"Your account movements will appear here when available."}</span>{rows.length>0&&<button className="za-button" type="button" onClick={()=>{setQuery("");setKind("all");setStatus("all");}}>Clear filters</button>}</div>}
   <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap",marginTop:14,color:"var(--za-muted)",fontSize:9}}><span>Showing {filtered.length} of {rows.length} recent records</span><span>Secure account activity</span></div>
  </section>
 </section>;
}
