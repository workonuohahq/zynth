"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Search, UserRound, UsersRound } from "lucide-react";

type Role={key:string;name:string};
type Row={
  id:string;email:string|null;full_name:string|null;role?:string;roles?:Role[];
  portfolio_value?:number;investment_count?:number;active_investments?:number;
  account_status?:string;created_at:string|null;code?:string;zpa_code?:string;
  qualified_count?:number;qualifying_count?:number;qualified_capital?:number;
  team_size?:number;all_time_qualified_count?:number;appointed_at?:string;
  referral_lineage?:{inviter?:{id:string;full_name:string|null;role?:string}|null;source?:string}|null;
};
const money=(value:number)=>`₦${Number(value||0).toLocaleString("en-NG",{maximumFractionDigits:2})}`;
type Segment="investors"|"members"|"zpas"|"lead-zpas";

export default function AdminUsers({initialUsers,refreshKey,segment="investors"}:{
  initialUsers:Row[];refreshKey?:number;segment?:Segment;
}){
  const [rows,setRows]=useState<Row[]>(initialUsers||[]);
  const [total,setTotal]=useState(initialUsers?.length||0);
  const [activeTotal,setActiveTotal]=useState(0);
  const [query,setQuery]=useState("");
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  async function load(){
    setLoading(true);setError("");
    try{
      const params=new URLSearchParams({segment});
      if(query.trim())params.set("q",query.trim());
      const response=await fetch("/api/admin/users?"+params.toString(),{cache:"no-store"});
      const payload=await response.json();
      if(!response.ok)throw new Error(payload.error||"Unable to load directory.");
      setRows(Array.isArray(payload.items)?payload.items:[]);
      setTotal(Number(payload.total||0));setActiveTotal(Number(payload.active_total||0));
    }catch(cause){setError(cause instanceof Error?cause.message:"Unable to load directory.");}
    finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[refreshKey,segment]);
  const portfolioTotal=rows.reduce((sum,row)=>sum+Number(row.portfolio_value||0),0);
  const activePositions=rows.reduce((sum,row)=>sum+Number(row.active_investments||0),0);
  const isMembers=segment === "members";
  const isInvestor=segment==="investors",isLead=segment==="lead-zpas";
  const title=isMembers?"Members":isInvestor?"Investors":isLead?"Lead ZPAs":"ZPAs";
  const roleLabel=isLead?"Lead ZPA":isInvestor?"Investor":isMembers?"Member":"ZPA";
  const roleKeys=(row:Row)=>(Array.isArray(row.roles)?row.roles.map(r=>r.name||r.key).filter(Boolean):[]);
  return <div className="investor-directory">
    <div className="investor-directory-metrics">
      {isInvestor?<><div><small>QUALIFIED INVESTORS</small><strong>{total.toLocaleString("en-NG")}</strong></div>
        <div><small>VISIBLE PORTFOLIO VALUE</small><strong>{money(portfolioTotal)}</strong></div>
        <div><small>ACTIVE POSITIONS</small><strong>{activePositions.toLocaleString("en-NG")}</strong></div></>
      :<><div><small>{title.toUpperCase()}</small><strong>{total.toLocaleString("en-NG")}</strong></div>
        <div><small>ACTIVE ACCOUNTS</small><strong>{activeTotal.toLocaleString("en-NG")}</strong></div>
        <div><small>OTHER ACCOUNT STATES</small><strong>{Math.max(total-activeTotal,0).toLocaleString("en-NG")}</strong></div></>}
    </div>
    <div className="investor-directory-search">
      <label className="investor-search-field"><Search size={16}/><input value={query}
        onChange={event=>setQuery(event.target.value)} onKeyDown={event=>event.key==="Enter"&&void load()}
        placeholder={`Search ${title.toLowerCase()} by name, email or account ID`} aria-label={`Search ${title}`}/></label>
      <button className="primary investor-search-button" onClick={()=>void load()} disabled={loading}>{loading?"Searching…":"Search"}</button>
    </div>
    {error&&<div className="investor-directory-error" role="alert">{error}</div>}
    <div className="investor-table" role="table" aria-label={title}>
      <div className="investor-table-head" role="row"><span role="columnheader">{title.slice(0,-1)} account</span>
        {isInvestor?<><span role="columnheader">Portfolio value</span><span role="columnheader">Active positions</span></>
        :<><span role="columnheader">Account status</span><span role="columnheader">{isLead?"Appointed":"Joined"}</span></>}
        <span role="columnheader" className="investor-action-heading">Action</span>
      </div>
      {rows.map(row=><div className="investor-table-row" role="row" key={row.id}>
        <div className="investor-account-cell" role="cell"><span className="investor-avatar"><UserRound size={17}/></span>
          <span className="investor-account-copy"><b>{row.full_name||"Unnamed account"}</b><small>{row.email||row.id}</small>
            <em>{roleLabel}</em>
            <small className="admin-inviter-line">Invited by: <b>{row.referral_lineage?.inviter?.full_name|| (row.referral_lineage?.source==="direct_registration"?"Direct registration":"Not recorded")}</b></small>
            {row.referral_lineage?.inviter?.role&&<small>{row.referral_lineage.inviter.role} · upline</small>}
            {roleKeys(row).map(role=><small key={role}>{role}</small>)}
          </span>
        </div>
        {isInvestor?<><div className="investor-value-cell" role="cell"><small>Portfolio value</small><b>{money(Number(row.portfolio_value||0))}</b></div>
          <div className="investor-position-cell" role="cell"><small>Active positions</small><b>{Number(row.active_investments||0).toLocaleString("en-NG")}</b></div></>
        :<><div className="investor-value-cell" role="cell"><small>Account status</small><b>{(row.account_status||"unknown").replaceAll("_"," ")}</b></div>
          <div className="investor-position-cell" role="cell"><small>{isLead?"Appointed":"Joined"}</small>
            <b>{(row.appointed_at||row.created_at)?new Date(row.appointed_at||row.created_at!).toLocaleDateString("en-NG"):"—"}</b></div></>}
        <div className="investor-manage-cell" role="cell"><Link className="investor-manage-button" href={"/admin/users/"+row.id}>Manage <ArrowUpRight size={14}/></Link></div>
      </div>)}
      {!rows.length&&!loading&&<div className="investor-directory-empty"><UsersRound size={24}/>
        <b>{isMembers?"No members found":isInvestor?"No qualified investors found":`No ${title.toLowerCase()} found`}</b>
        <p>{isMembers?"Standard registered accounts appear here until they qualify for Investor access or receive another approved platform role."
          :isInvestor?"Only accounts with an active investment that has completed the ZPA qualification period."
          :isLead?"Only accounts with an active, canonical Lead ZPA role."
          :"Only accounts with an active, canonical ZPA role and without the Lead ZPA role."}</p>
      </div>}
      {loading&&!rows.length&&<div className="investor-directory-loading">Loading {title.toLowerCase()}…</div>}
    </div>
  </div>;
}
