"use client";
import {useEffect,useState} from "react";
import {Activity,CheckCircle2,ChevronDown,RefreshCw,Settings2,Target,UsersRound,WalletCards} from "lucide-react";
import LeadZpaAdmin from "@/components/lead-zpa-admin";
import ZpaInsightsPanel from "@/components/zpa-insights-panel";

const money=(n:any)=>`₦${Number(n||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2})}`;

export default function AdminZpa({refreshKey=0}:{refreshKey?:number}){
 const[data,setData]=useState<any>(null),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[message,setMessage]=useState("");
 const[settings,setSettings]=useState<any>({enabled:true,qualification_period_days:10,settlement_period_days:0,capital_incentive_rate:5,minimum_qualifying_investment:5500});
 const[salarySettings,setSalarySettings]=useState<any>({enabled:false,salary_amount:0,required_qualified_investors:1,minimum_retention_rate:0});

 async function load(){
  setLoading(true);setMessage("");
  try{
   const r=await fetch("/api/admin/zpa",{cache:"no-store"}),j=await r.json();
   if(!r.ok)throw new Error(j.error||"Unable to load ZPA management.");
   setData(j);setSettings(j.settings||{});setSalarySettings(j.salary?.settings||{enabled:false,salary_amount:0,required_qualified_investors:1,minimum_retention_rate:0});
  }catch(e){setMessage(e instanceof Error?e.message:"Unable to load ZPA management.");}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[refreshKey]);

 async function saveSettings(){
  setSaving(true);setMessage("");
  try{
   const r=await fetch("/api/admin/zpa",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"settings",...settings})});
   const j=await r.json();if(!r.ok)throw new Error(j.error||"Could not save settings.");
   setSettings(j);setMessage("ZPA settings saved and audited.");
  }catch(e){setMessage(e instanceof Error?e.message:"Could not save settings.");}
  finally{setSaving(false);}
 }
 async function saveSalarySettings(){
  setSaving(true);setMessage("");
  try{
   const r=await fetch("/api/admin/zpa",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"salary_settings",...salarySettings})});
   const j=await r.json();if(!r.ok)throw new Error(j.error||"Could not save salary settings.");
   setSalarySettings({enabled:j.salary_enabled,salary_amount:j.salary_amount,required_qualified_investors:j.salary_required_qualified_investors,minimum_retention_rate:j.salary_min_retention_rate});
   await load();
   setMessage("ZPA salary rules saved and audited. Open cycles were updated.");
  }catch(e){setMessage(e instanceof Error?e.message:"Could not save salary settings.");}
  finally{setSaving(false);}
 }

 if(loading&&!data)return <section className="admin-section"><div className="admin-card"><div className="trader-loading"><RefreshCw className="spin" size={18}/> Loading ZPA management…</div></div></section>;
 if(!data)return <section className="admin-section zpa-admin-workspace"><div className="admin-notice" role="alert">{message||"ZPA management could not be loaded."}</div><button className="primary" onClick={()=>void load()}><RefreshCw size={14}/> Retry</button></section>;

 const zpas=data.zpas||[],earnings=data.recent_earnings||[];
 const activeCount=data.active_zpa_count??zpas.filter((z:any)=>z.account_status==="active").length;
 return <section className="admin-section zpa-admin-workspace">
  {message&&<div className="admin-notice" role="status">{message}</div>}

  <section className="zpa-admin-overview">
   <div className="zpa-admin-overview-head"><div><span className="muted">GROWTH / ZPA PROGRAMME</span><h2>Acquisition performance</h2><p>Partner activity, conversion intelligence and programme controls in one organised workspace.</p></div><span className="zpa-admin-live"><i/> Live configuration</span></div>
   <div className="zpa-admin-kpis">
    <div><small>ACTIVE ZPAs</small><strong>{activeCount}</strong></div>
    <div><small>30-DAY ZPA SALARY</small><strong>{salarySettings.enabled?money(salarySettings.salary_amount):"Disabled"}</strong></div>
    <div><small>CAPITAL INCENTIVE</small><strong>{Number(settings.capital_incentive_rate||0)}%</strong></div>
    <div><small>QUALIFICATION</small><strong>{settings.qualification_period_days||0} days</strong></div>
   </div>
  </section>

  <ZpaInsightsPanel/>

  <details className="zpa-admin-fold">
   <summary><span className="zpa-admin-fold-icon"><UsersRound size={16}/></span><span className="zpa-admin-fold-copy"><b>Team leadership & assignments</b><small>Appoint Lead ZPAs, review team coverage and manage assignments.</small></span><ChevronDown size={16}/></summary>
   <div className="zpa-admin-fold-body"><LeadZpaAdmin refreshKey={refreshKey}/></div>
  </details>

  <details className="zpa-admin-fold">
   <summary><span className="zpa-admin-fold-icon"><Settings2 size={16}/></span><span className="zpa-admin-fold-copy"><b>Programme rules & controls</b><small>{settings.enabled?"Programme enabled":"Programme paused"} · {settings.qualification_period_days} day qualification · {Number(settings.capital_incentive_rate||0)}% capital incentive</small></span><ChevronDown size={16}/></summary>
   <div className="zpa-admin-fold-body">
    <div className="zpa-admin-form-grid">
     <label className="zpa-field zpa-toggle-field"><span>Programme status</span><small>Pause new referral-code claims. Existing attributed investors and earned payouts continue to be honoured.</small><div className="zpa-toggle-row"><input type="checkbox" checked={!!settings.enabled} onChange={e=>setSettings({...settings,enabled:e.target.checked})}/><b>{settings.enabled?"Programme enabled":"Programme paused"}</b></div></label>
     <label className="zpa-field"><span>Qualification period</span><small>Days the first investment must remain qualified.</small><div className="zpa-input-wrap"><input type="number" min="1" max="365" value={settings.qualification_period_days??10} onChange={e=>setSettings({...settings,qualification_period_days:Number(e.target.value)})}/><em>days</em></div></label>
     <label className="zpa-field"><span>Settlement period</span><small>Days between qualification and available earnings.</small><div className="zpa-input-wrap"><input type="number" min="0" max="365" value={settings.settlement_period_days??0} onChange={e=>setSettings({...settings,settlement_period_days:Number(e.target.value)})}/><em>days</em></div></label>
     <label className="zpa-field"><span>Capital incentive</span><small>Percentage paid on the first qualifying investment only.</small><div className="zpa-input-wrap"><input type="number" min="0" max="100" step="0.01" value={settings.capital_incentive_rate??5} onChange={e=>setSettings({...settings,capital_incentive_rate:Number(e.target.value)})}/><em>%</em></div></label>
     <label className="zpa-field"><span>Minimum qualifying investment</span><small>First investment must meet this amount. Later top-ups do not create a second acquisition.</small><div className="zpa-input-wrap"><span>₦</span><input type="number" min="0" step="100" value={settings.minimum_qualifying_investment??5500} onChange={e=>setSettings({...settings,minimum_qualifying_investment:Number(e.target.value)})}/></div></label>
    </div>
    <div className="zpa-admin-form-footer"><span>Changes are audited and apply to new qualifying activity.</span><button className="primary" disabled={saving} onClick={saveSettings}>{saving?"Saving…":"Save programme rules"}</button></div>
   </div>
  </details>


  <details className="zpa-admin-fold">
   <summary><span className="zpa-admin-fold-icon"><WalletCards size={16}/></span><span className="zpa-admin-fold-copy"><b>30-day salary programme</b><small>{salarySettings.enabled?"Enabled":"Disabled"} · {money(salarySettings.salary_amount)} per successful cycle · {salarySettings.required_qualified_investors} qualified investors · {Number(salarySettings.minimum_retention_rate||0).toFixed(2)}% retention</small></span><ChevronDown size={16}/></summary>
   <div className="zpa-admin-fold-body">
    <div className="zpa-admin-form-grid">
     <label className="zpa-field zpa-toggle-field"><span>Salary programme status</span><small>When disabled, cycles are recorded as disabled and no salary is credited. Re-enabling updates open cycles.</small><div className="zpa-toggle-row"><input type="checkbox" checked={!!salarySettings.enabled} onChange={e=>setSalarySettings({...salarySettings,enabled:e.target.checked})}/><b>{salarySettings.enabled?"Salary enabled":"Salary disabled"}</b></div></label>
     <label className="zpa-field"><span>Salary per successful cycle</span><small>Fixed amount credited to the separate ZPA Earnings ledger.</small><div className="zpa-input-wrap"><span>₦</span><input type="number" min="0" step="100" value={salarySettings.salary_amount??0} onChange={e=>setSalarySettings({...salarySettings,salary_amount:Number(e.target.value)})}/></div></label>
     <label className="zpa-field"><span>Required qualified investors</span><small>Unique acquisitions whose 10-day qualification completes inside the 30-day cycle.</small><div className="zpa-input-wrap"><input type="number" min="1" step="1" value={salarySettings.required_qualified_investors??1} onChange={e=>setSalarySettings({...salarySettings,required_qualified_investors:Number(e.target.value)})}/><em>investors</em></div></label>
     <label className="zpa-field"><span>Minimum retention rate</span><small>Percentage of cycle-qualified investors still holding active investment capital at the cycle boundary.</small><div className="zpa-input-wrap"><input type="number" min="0" max="100" step="0.01" value={salarySettings.minimum_retention_rate??0} onChange={e=>setSalarySettings({...salarySettings,minimum_retention_rate:Number(e.target.value)})}/><em>%</em></div></label>
    </div>
    <div className="zpa-admin-form-footer"><span>Changes are audited and immediately apply to every open cycle. Closed cycles remain immutable.</span><button className="primary" disabled={saving} onClick={saveSalarySettings}>{saving?"Saving…":"Save salary rules"}</button></div>
    <div className="zpa-admin-directory">
     {(data.salary?.cycles||[]).map((c:any)=><div className="zpa-admin-person" key={c.id}>
      <div className="zpa-admin-person-details" style={{padding:"12px",display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:"10px"}}>
       <div><small>ZPA</small><b>{c.zpa_name||"ZPA"}</b></div>
       <div><small>CYCLE</small><b>#{c.cycle_number}</b></div>
       <div><small>QUALIFIED</small><b>{c.qualified_investors}/{c.required_qualified_investors}</b></div>
       <div><small>RETENTION</small><b>{Number(c.retention_rate||0).toFixed(2)}% / {Number(c.minimum_retention_rate||0).toFixed(2)}%</b></div>
       <div><small>SALARY</small><b>{money(c.salary_amount)}</b></div>
       <div><small>STATUS</small><b>{String(c.status||"scheduled").replaceAll("_"," ")}</b></div>
       <div><small>CYCLE ENDS</small><b>{new Date(c.ends_at).toLocaleDateString("en-NG")}</b></div>
       <div><small>CREDITED</small><b>{money(c.credited_amount)}</b></div>
      </div>
     </div>)}
     {!(data.salary?.cycles||[]).length&&<div className="zpa-admin-empty"><WalletCards size={20}/><b>No salary cycles yet</b><span>Cycles appear when a ZPA role is active.</span></div>}
    </div>
   </div>
  </details>

  <details className="zpa-admin-fold">
   <summary><span className="zpa-admin-fold-icon"><Target size={16}/></span><span className="zpa-admin-fold-copy"><b>ZPA performance directory</b><small>{zpas.length} partner accounts · earnings, pipeline and qualified acquisitions.</small></span><ChevronDown size={16}/></summary>
   <div className="zpa-admin-fold-body">
    <div className="zpa-admin-directory">
     {zpas.map((z:any)=><details className="zpa-admin-person" key={z.id}>
      <summary><span className="zpa-admin-person-main"><span className="zpa-admin-avatar"><Target size={15}/></span><span><b>{z.full_name||"Unnamed ZPA"}</b><small>{z.zpa_code||"Identity pending"} · {z.email||z.id}</small></span></span><span className="zpa-admin-person-status">{(z.account_status||"unknown").replaceAll("_"," ")}</span><strong>{money(z.total_earned)} earned</strong><ChevronDown size={14}/></summary>
      <div className="zpa-admin-person-details">
       <div><small>QUALIFIED</small><b>{Number(z.qualified_count||0).toLocaleString("en-NG")}</b></div>
       <div><small>CAPITAL ACQUIRED</small><b>{money(z.capital_acquired)}</b></div>
       <div><small>QUALIFYING</small><b>{money(z.qualifying)}</b></div>
       <div><small>PENDING</small><b>{money(z.pending)}</b></div>
       <div><small>MONTH-END WITHHELD</small><b>{money(z.month_end_withheld)}</b></div>
       <div><small>AVAILABLE</small><b>{money(z.available)}</b></div>
       <div><small>PAID</small><b>{money(z.total_paid)}</b></div>
       <div><small>TOTAL EARNED</small><b>{money(z.total_earned)}</b></div>
      </div>
     </details>)}
     {!zpas.length&&<div className="zpa-admin-empty"><Target size={20}/><b>No ZPA accounts yet</b><span>Partner accounts will appear here when their roles are assigned.</span></div>}
    </div>
   </div>
  </details>

  <details className="zpa-admin-fold">
   <summary><span className="zpa-admin-fold-icon"><WalletCards size={16}/></span><span className="zpa-admin-fold-copy"><b>Recent incentive ledger</b><small>{earnings.length} recent transactions · first-investment commissions and salary payments.</small></span><ChevronDown size={16}/></summary>
   <div className="zpa-admin-fold-body">
    <div className="zpa-admin-ledger">
     {earnings.map((e:any)=><div className="zpa-admin-ledger-row" key={e.id}><span className="zpa-admin-avatar">{e.earning_type==="salary"?<WalletCards size={14}/>:<Target size={14}/>}</span><span><b>{e.zpa_name||"ZPA"}</b><small>{String(e.earning_type||"incentive").replaceAll("_"," ")} · {e.status||"unknown"}{e.investor_name?" · "+e.investor_name:""}</small></span><strong>{money(e.amount)}</strong></div>)}
     {!earnings.length&&<div className="zpa-admin-empty"><CheckCircle2 size={20}/><b>No recent incentives</b><span>Newly earned incentives will be listed here.</span></div>}
    </div>
   </div>
  </details>

  <style jsx global>{`
   .zpa-admin-workspace{gap:14px}
   .zpa-admin-overview{padding:20px;border:1px solid #2a2a2a;border-radius:15px;background:linear-gradient(145deg,#151613,#0d0e0d);color:#f1eee7}
   .zpa-admin-overview-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:17px}
   .zpa-admin-overview-head h2{margin:6px 0;font-size:21px;letter-spacing:-.035em}
   .zpa-admin-overview-head p{margin:0;color:#929087;font-size:11px;line-height:1.6}
   .zpa-admin-live{display:inline-flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid #344a38;border-radius:99px;color:#9cc4a3;font-size:9px;font-weight:800;white-space:nowrap}
   .zpa-admin-live i{width:6px;height:6px;border-radius:50%;background:#71bd82;box-shadow:0 0 0 3px #71bd8222}
   .zpa-admin-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}
   .zpa-admin-kpis>div{min-width:0;padding:12px 14px;border:1px solid #292a26;border-radius:11px;background:#0b0d0c}
   .zpa-admin-kpis small,.zpa-admin-person-details small,.zpa-admin-milestone small{display:block;color:#8e897e;font-size:8px;font-weight:850;letter-spacing:.1em}
   .zpa-admin-kpis strong{display:block;margin-top:7px;color:#eee8db;font-size:clamp(16px,2vw,21px);font-variant-numeric:tabular-nums}
   .zpa-admin-fold{overflow:hidden;border:1px solid #292a28;border-radius:13px;background:#101210;color:#eee9df}
   .zpa-admin-fold>summary{display:flex;align-items:center;gap:12px;min-height:70px;padding:13px 16px;cursor:pointer;list-style:none}
   .zpa-admin-fold>summary::-webkit-details-marker,.zpa-admin-person>summary::-webkit-details-marker{display:none}
   .zpa-admin-fold>summary>svg{margin-left:auto;color:#958b78;transition:transform .18s}
   .zpa-admin-fold[open]>summary>svg{transform:rotate(180deg)}
   .zpa-admin-fold-icon{display:grid;place-items:center;flex:0 0 36px;width:36px;height:36px;border:1px solid #4a3d27;border-radius:10px;background:#211a10;color:#d8b875}
   .zpa-admin-fold-copy{display:grid;gap:4px;min-width:0}
   .zpa-admin-fold-copy b{font-size:12px;font-weight:750}
   .zpa-admin-fold-copy small{color:#8b887f;font-size:10px;line-height:1.5}
   .zpa-admin-fold-body{padding:0 15px 16px;border-top:1px solid #242621}
   .zpa-admin-fold-body>.admin-card,.zpa-admin-fold-body>.lead-zpa-panel{margin-top:14px}
   .zpa-admin-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding-top:15px}
   .zpa-admin-form-grid .zpa-field{display:grid;gap:7px;min-width:0;padding:13px;border:1px solid #292b27;border-radius:10px;background:#0b0d0c}
   .zpa-admin-form-grid .zpa-field>span{color:#e3ddcf;font-size:11px;font-weight:750}
   .zpa-admin-form-grid .zpa-field>small{color:#89877e;font-size:9px;line-height:1.5}
   .zpa-admin-form-grid .zpa-toggle-field{grid-column:1/-1}
   .zpa-admin-form-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px;padding-top:13px;border-top:1px solid #292a26}
   .zpa-admin-form-footer>span,.zpa-admin-helper{color:#8e8a80;font-size:10px;line-height:1.5}
   
   .zpa-admin-milestone{display:grid;grid-template-columns:1fr minmax(150px,.7fr) auto;align-items:center;gap:14px;padding:12px;border:1px solid #292a26;border-radius:10px;background:#0b0d0c}
   .zpa-admin-milestone b{display:block;margin-top:5px;font-size:11px}
   .zpa-admin-milestone label{display:grid;gap:6px}
   .zpa-admin-milestone>strong{font-size:12px;color:#e4c987;white-space:nowrap}
   .zpa-admin-directory{display:grid;gap:7px;padding-top:14px}
   .zpa-admin-person{overflow:hidden;border:1px solid #292a26;border-radius:10px;background:#0b0d0c}
   .zpa-admin-person>summary{display:grid;grid-template-columns:minmax(0,1fr) auto auto 18px;align-items:center;gap:14px;min-height:64px;padding:10px 13px;cursor:pointer;list-style:none}
   .zpa-admin-person-main{display:flex;align-items:center;gap:10px;min-width:0}
   .zpa-admin-person-main>span:last-child{display:grid;gap:4px;min-width:0}
   .zpa-admin-person-main b,.zpa-admin-ledger-row b{overflow:hidden;color:#eee9df;font-size:11px;text-overflow:ellipsis;white-space:nowrap}
   .zpa-admin-person-main small,.zpa-admin-ledger-row small{overflow:hidden;color:#85847c;font-size:9px;text-overflow:ellipsis;white-space:nowrap}
   .zpa-admin-avatar{display:grid;place-items:center;flex:0 0 34px;width:34px;height:34px;border:1px solid #4a3d27;border-radius:10px;background:#211a10;color:#d8b875}
   .zpa-admin-person-status{padding:4px 7px;border-radius:99px;background:#191b17;color:#a9b9a0;font-size:8px;text-transform:uppercase;white-space:nowrap}
   .zpa-admin-person>summary>strong{font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap}
   .zpa-admin-person>summary>svg{color:#888;transition:transform .18s}
   .zpa-admin-person[open]>summary>svg{transform:rotate(180deg)}
   .zpa-admin-person-details{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding:12px;border-top:1px solid #242621}
   .zpa-admin-person-details>div{padding:10px;border-radius:8px;background:#131612;min-width:0}
   .zpa-admin-person-details b{display:block;margin-top:5px;font-size:10px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
   .zpa-admin-ledger{display:grid;gap:0;padding-top:8px}
   .zpa-admin-ledger-row{display:flex;align-items:center;gap:10px;padding:11px 2px;border-bottom:1px solid #242621}
   .zpa-admin-ledger-row>span:nth-child(2){display:grid;gap:4px;flex:1;min-width:0}
   .zpa-admin-ledger-row>strong{font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap}
   .zpa-admin-empty{display:grid;justify-items:center;gap:6px;padding:28px 12px;color:#89877e;text-align:center}
   .zpa-admin-empty svg{color:#b89b63}.zpa-admin-empty b{color:#e6e0d5;font-size:11px}.zpa-admin-empty span{font-size:9px}
   @media(max-width:760px){.zpa-admin-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.zpa-admin-overview{padding:16px}.zpa-admin-form-grid{grid-template-columns:1fr}.zpa-admin-milestone{grid-template-columns:1fr 1fr}.zpa-admin-milestone>strong{grid-column:1/-1}.zpa-admin-person>summary{grid-template-columns:minmax(0,1fr) auto 18px;gap:9px}.zpa-admin-person-status{display:none}.zpa-admin-person-details{grid-template-columns:repeat(2,minmax(0,1fr))}.zpa-admin-fold-body{padding:0 9px 12px}}
   @media(max-width:430px){.zpa-admin-overview-head{flex-direction:column}.zpa-admin-fold>summary{gap:9px;padding:11px}.zpa-admin-fold-copy b{font-size:11px}.zpa-admin-person>summary>strong{font-size:10px}.zpa-admin-form-footer{align-items:flex-start;flex-direction:column}.zpa-admin-form-footer button{width:100%}}
   @media(prefers-reduced-motion:reduce){.zpa-admin-fold>summary>svg,.zpa-admin-person>summary>svg{transition:none}}
  `}</style>
 </section>;
}
