"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock3, Copy, ExternalLink, LockKeyhole, ShieldCheck, WalletCards } from "lucide-react";

type Settings = {
  global_min_deposit:number; deposits_enabled:boolean; deposit_page_title:string; deposit_page_subtitle:string; deposit_page_notice:string; deposit_instructions:string;
  flutterwave_enabled:boolean; flutterwave_title:string; flutterwave_account_name:string; flutterwave_account_number:string; flutterwave_bank_name:string; flutterwave_extra:string;
  paystack_enabled:boolean; paystack_title:string; paystack_account_name:string; paystack_account_number:string; paystack_bank_name:string; paystack_extra:string;
};
type DepositRequest = { id:string; amount:number; fee_amount:number; total_amount:number; fee_pct:number; fee_fixed_amount:number; method:string; status:string; reference:string; payment_reference:string|null; user_note:string|null; admin_note:string|null; created_at:string; processed_at:string|null; deposit_boost_code:string|null; deposit_boost_pct:number; deposit_boost_amount:number; deposit_boost_applied_at:string|null };

const money=(n:number)=>`₦${Number(n||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2})}`;

export default function DepositPaymentPage(){
  const {id}=useParams<{id:string}>();
  const [returnTo,setReturnTo]=useState("/dashboard/investments");
  useEffect(()=>{const raw=new URLSearchParams(window.location.search).get("returnTo")||"/dashboard/investments";setReturnTo(raw.startsWith("/dashboard/")?raw:"/dashboard/investments");},[]);
  const [request,setRequest]=useState<DepositRequest|null>(null);
  const [settings,setSettings]=useState<Settings|null>(null);
  const [loading,setLoading]=useState(true);
  const [copied,setCopied]=useState("");
  const [error,setError]=useState("");

  async function load(){
    try{
      const r=await fetch(`/api/deposits/${id}`,{cache:"no-store"});
      const d=await r.json();
      if(!r.ok) throw new Error(d.error||"Unable to load payment page.");
      setRequest(d.request);setSettings(d.settings);
    }catch(e){setError(e instanceof Error?e.message:"Unable to load payment page.");}
    finally{setLoading(false);}
  }
  useEffect(()=>{load();const t=setInterval(load,10000);return()=>clearInterval(t)},[id]);

  const methods=useMemo(()=>{
    if(!settings)return [];
    const available=[{
      key:"flutterwave",enabled:settings.flutterwave_enabled,title:settings.flutterwave_title,accountName:settings.flutterwave_account_name,accountNumber:settings.flutterwave_account_number,bankName:settings.flutterwave_bank_name,extra:settings.flutterwave_extra
    },{
      key:"paystack",enabled:settings.paystack_enabled,title:settings.paystack_title,accountName:settings.paystack_account_name,accountNumber:settings.paystack_account_number,bankName:settings.paystack_bank_name,extra:settings.paystack_extra
    }];
    return available.filter(x=>x.enabled&&(request?.method==="manual"||x.key===request?.method));
  },[settings,request]);
  async function copy(value:string,label:string){
    await navigator.clipboard.writeText(value);setCopied(label);setTimeout(()=>setCopied(""),1500);
  }

  if(loading)return <main className="payment-shell"><div className="payment-loading">Loading secure payment page…</div></main>;
  if(error||!request||!settings)return <main className="payment-shell"><div className="payment-error"><b>{error||"Payment request unavailable."}</b><Link href={returnTo}>Return to investment</Link></div></main>;

  const confirmed=request.status==="confirmed";
  const rejected=request.status==="rejected";
  const cancelled=request.status==="cancelled";
  async function cancelRequest(){
    const requestId=request?.id;
    if(!requestId){setError("Payment request is unavailable.");return;}
    if(!confirm("Cancel this payment request? You can start a new request afterwards."))return;
    setError("");
    try{const r=await fetch("/api/deposits/cancel",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({depositId:requestId})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Unable to cancel request.");await load();}
    catch(e){setError(e instanceof Error?e.message:"Unable to cancel request.");}
  }

  return <main className="payment-shell">
    <style jsx global>{`
      .payment-shell{min-height:100vh;background:#f5f6f8;color:#111827;padding:36px 18px 64px}
      .payment-wrap{max-width:940px;margin:0 auto}
      .payment-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:26px}
      .payment-brand{font-weight:800;letter-spacing:.16em;font-size:14px}
      .payment-back{display:inline-flex;align-items:center;gap:7px;color:#64748b;text-decoration:none;font-size:13px}
      .payment-card{background:#fff;border:1px solid #e5e7eb;border-radius:24px;box-shadow:0 18px 60px rgba(15,23,42,.08);overflow:hidden}
      .payment-hero{padding:30px 30px 24px;border-bottom:1px solid #eef0f3}
      .payment-eyebrow{font-size:11px;letter-spacing:.16em;color:#64748b;font-weight:800}
      .payment-hero h1{font-size:32px;line-height:1.1;margin:8px 0 8px;letter-spacing:-.03em}
      .payment-hero p{max-width:650px;color:#64748b;margin:0;line-height:1.6}
      .payment-amount{margin-top:22px;padding:18px 20px;border-radius:16px;background:#101827;color:#fff;display:flex;justify-content:space-between;align-items:center}
      .payment-amount span{color:#aab4c4;font-size:12px}.payment-amount strong{font-size:25px}
      .payment-fee-breakdown{margin-top:14px;padding:14px 15px;border:1px solid #e5e7eb;border-radius:14px;background:#fbfcfe}.payment-fee-breakdown>div{display:flex;justify-content:space-between;gap:14px;padding:7px 0;font-size:12px}.payment-fee-breakdown span{color:#64748b}.payment-fee-breakdown b{color:#334155}.payment-fee-total{border-top:1px solid #e5e7eb;margin-top:5px;padding-top:11px!important}.payment-fee-total strong{font-size:16px;color:#111827}.payment-reference{margin-top:14px;padding:14px 15px;border:1px dashed #cbd5e1;border-radius:14px;background:#f8fafc;display:flex;justify-content:space-between;align-items:center;gap:14px}.payment-reference-copy{min-width:0}.payment-reference-label{display:block;color:#64748b;font-size:10px;font-weight:800;letter-spacing:.12em}.payment-reference-value{display:block;margin-top:5px;font:800 16px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.08em;color:#0f172a}.payment-reference-help{display:block;margin-top:5px;color:#64748b;font-size:11px;line-height:1.4}.payment-reference .copy-btn{flex:0 0 auto;border:1px solid #dbe3ec;background:#fff;border-radius:9px;padding:8px 10px;margin:0;font-weight:700}
      .payment-body{padding:26px 30px}
      .payment-notice{display:flex;gap:10px;padding:14px 15px;border-radius:14px;background:#f7f9fc;border:1px solid #e7ebf0;color:#526074;font-size:13px;line-height:1.55}
      .payment-section-title{margin:25px 0 12px;font-size:12px;letter-spacing:.13em;color:#64748b;font-weight:800}
      .method-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
      .method{border:1px solid #e4e8ee;border-radius:18px;padding:19px;background:#fff}
      .method-head{display:flex;justify-content:space-between;gap:12px;align-items:center;margin-bottom:17px}
      .method-brand{font-weight:800;font-size:17px}.method-tag{font-size:10px;font-weight:800;letter-spacing:.08em;padding:5px 8px;border-radius:999px;background:#f1f5f9;color:#475569}
      .detail{padding:11px 0;border-top:1px solid #eef0f3;display:flex;justify-content:space-between;gap:14px}.detail span{color:#64748b;font-size:12px}.detail b{font-size:13px;text-align:right}
      .copy-btn{border:0;background:transparent;color:#334155;cursor:pointer;display:inline-flex;align-items:center;gap:4px;font-size:11px;margin-left:7px}
      .method-extra{color:#64748b;font-size:12px;line-height:1.5;margin-top:12px}
      .payment-steps{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
      .step{padding:15px;border:1px solid #e8ebef;border-radius:14px}.step-num{font-size:10px;color:#94a3b8;font-weight:800}.step b{display:block;margin-top:7px;font-size:13px}.step span{display:block;color:#64748b;font-size:11px;line-height:1.45;margin-top:5px}
      .status-box{margin-top:22px;padding:17px;border-radius:16px;border:1px solid #e5e7eb;display:flex;align-items:center;gap:12px}.status-box b{display:block}.status-box span{font-size:12px;color:#64748b}
      .status-pending svg{color:#a16207}.status-confirmed svg{color:#15803d}.status-rejected svg{color:#b91c1c}
      .payment-actions{display:flex;gap:10px;margin-top:22px}.payment-action{display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:12px;padding:12px 16px;text-decoration:none;font-weight:700;font-size:13px}.payment-primary{background:#111827;color:#fff}.payment-secondary{border:1px solid #e2e8f0;color:#334155;background:#fff}
      .payment-foot{margin-top:15px;color:#94a3b8;font-size:11px;text-align:center}
      .payment-loading,.payment-error{max-width:600px;margin:20vh auto;text-align:center;background:#fff;padding:35px;border:1px solid #e5e7eb;border-radius:20px}.payment-error a{display:block;margin-top:15px;color:#111827}
      @media(max-width:700px){.payment-hero,.payment-body{padding:22px 18px}.payment-hero h1{font-size:27px}.method-grid,.payment-steps{grid-template-columns:1fr}.payment-top{margin-bottom:18px}.payment-amount strong{font-size:21px}}

      /* ZYNTH premium payment experience */
      .payment-shell{position:relative;isolation:isolate;overflow:hidden;background:radial-gradient(ellipse at 12% 4%,rgba(99,102,241,.13),transparent 34%),radial-gradient(ellipse at 92% 28%,rgba(16,185,129,.10),transparent 30%),linear-gradient(145deg,#f7f8fc 0%,#eef1f8 52%,#f8fafc 100%);padding-top:clamp(22px,4vw,48px)}
      .payment-shell:before,.payment-shell:after{content:"";position:fixed;z-index:-1;pointer-events:none;border-radius:50%;filter:blur(2px);opacity:.55}
      .payment-shell:before{width:280px;height:280px;top:10%;left:-190px;background:radial-gradient(circle,rgba(99,102,241,.18),transparent 70%)}
      .payment-shell:after{width:360px;height:360px;right:-240px;bottom:4%;background:radial-gradient(circle,rgba(16,185,129,.15),transparent 70%)}
      .payment-wrap{max-width:980px;animation:zynthPaymentEnter .65s cubic-bezier(.2,.75,.25,1) both}
      .payment-top{margin-bottom:20px}
      .payment-brand{font-size:15px;letter-spacing:.22em;background:linear-gradient(100deg,#171a38 0%,#5554c8 55%,#059669 100%);background-clip:text;-webkit-background-clip:text;color:transparent}
      .payment-back{padding:9px 13px;border:1px solid rgba(148,163,184,.25);border-radius:999px;background:rgba(255,255,255,.68);backdrop-filter:blur(12px);transition:all .22s ease}
      .payment-back:hover{transform:translateX(-3px);border-color:rgba(99,102,241,.35);color:#3730a3}
      .payment-card{border:1px solid rgba(255,255,255,.82);border-radius:28px;box-shadow:0 30px 90px rgba(27,35,75,.12),0 3px 12px rgba(27,35,75,.04);background:rgba(255,255,255,.94);backdrop-filter:blur(18px)}
      .payment-hero{position:relative;overflow:hidden;padding:clamp(24px,4vw,42px);border:0;color:#fff;background:radial-gradient(ellipse at 88% 10%,rgba(99,102,241,.52),transparent 35%),radial-gradient(ellipse at 10% 110%,rgba(16,185,129,.22),transparent 42%),linear-gradient(125deg,#10152f 0%,#171c43 52%,#20265a 100%)}
      .payment-hero:after{content:"";position:absolute;inset:0;pointer-events:none;opacity:.15;background-image:linear-gradient(rgba(255,255,255,.12) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.12) 1px,transparent 1px);background-size:42px 42px;mask-image:linear-gradient(90deg,transparent,#000 55%,transparent)}
      .payment-eyebrow{position:relative;z-index:1;display:inline-flex;align-items:center;gap:8px;color:#b9c4ff;letter-spacing:.19em}
      .payment-eyebrow:before{content:"";width:7px;height:7px;border-radius:50%;background:#5eead4;box-shadow:0 0 0 5px rgba(94,234,212,.12),0 0 18px #5eead4}
      .payment-hero h1{position:relative;z-index:1;font-size:clamp(27px,4vw,39px);letter-spacing:-.045em;margin-top:14px}
      .payment-hero p{position:relative;z-index:1;color:#c4cbe1;max-width:620px;font-size:14px}
      .payment-amount{position:relative;z-index:1;margin-top:28px;padding:20px 22px;border:1px solid rgba(255,255,255,.17);border-radius:19px;background:linear-gradient(110deg,rgba(255,255,255,.12),rgba(255,255,255,.055));box-shadow:inset 0 1px rgba(255,255,255,.12);backdrop-filter:blur(12px)}
      .payment-amount span{color:#c0c8e0;font-size:11px;font-weight:800;letter-spacing:.14em}
      .payment-amount strong{font-size:clamp(24px,4vw,34px);letter-spacing:-.035em;font-variant-numeric:tabular-nums}
      .payment-fee-breakdown{position:relative;z-index:1;margin-top:12px;padding:13px 17px;border-color:rgba(255,255,255,.14);background:rgba(9,13,35,.42);backdrop-filter:blur(10px)}
      .payment-fee-breakdown span{color:#c0c8df}.payment-fee-breakdown b{color:#f3f5ff}.payment-fee-total{border-color:rgba(255,255,255,.16)}.payment-fee-total strong{color:#fff}
      .payment-reference{position:relative;z-index:1;border-color:rgba(167,243,208,.34);background:rgba(6,15,34,.48);color:#fff}
      .payment-reference-label,.payment-reference-help{color:#b6c4d8}.payment-reference-value{color:#fff;overflow-wrap:anywhere}
      .payment-reference .copy-btn{background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.22);color:#fff;min-height:38px}
      .payment-body{padding:clamp(20px,4vw,36px)}
      .payment-notice{border-color:#dce8ff;background:linear-gradient(105deg,#f1f5ff,#f0fdf9);color:#465575;border-radius:15px}
      .payment-notice svg{flex:0 0 auto;color:#4f46e5}
      .payment-section-title{display:flex;align-items:center;gap:10px;margin-top:30px;color:#59627d;font-size:10px;letter-spacing:.18em}
      .payment-section-title:after{content:"";height:1px;flex:1;background:linear-gradient(90deg,#e2e7f0,transparent)}
      .method-grid{gap:16px}
      .method{position:relative;overflow:hidden;border:1px solid #e4e8f2;border-radius:19px;padding:20px;background:linear-gradient(145deg,#fff,#fbfcff);box-shadow:0 5px 18px rgba(26,35,75,.035);transition:transform .25s ease,border-color .25s ease,box-shadow .25s ease}
      .method:before{content:"";position:absolute;inset:0 auto 0 0;width:3px;background:linear-gradient(180deg,#6366f1,#34d399);opacity:.8}
      .method:hover{transform:translateY(-4px);border-color:#c7d2fe;box-shadow:0 16px 34px rgba(57,65,130,.10)}
      .method-brand{color:#171c3d;font-size:16px;letter-spacing:-.02em}
      .method-tag{background:#ecfdf5;color:#047857;border:1px solid #bbf7d0}
      .detail{border-color:#edf0f6}.detail span{font-size:11px}.detail b{color:#202746;overflow-wrap:anywhere}
      .copy-btn{border-radius:7px;padding:5px 7px;transition:background .2s ease,color .2s ease}.copy-btn:hover{background:#eef2ff;color:#4338ca}
      .step{border-color:#e6eaf2;border-radius:15px;background:linear-gradient(145deg,#fff,#fafbff);transition:transform .22s ease,box-shadow .22s ease}
      .step:hover{transform:translateY(-3px);box-shadow:0 10px 24px rgba(31,41,90,.07)}
      .step-num{display:inline-grid;place-items:center;width:27px;height:27px;border-radius:9px;background:#eef2ff;color:#4f46e5;font-size:10px}
      .step b{color:#202746}
      .status-box{border-radius:16px;background:#f8fafc}
      .status-pending{border-color:#fde68a;background:linear-gradient(100deg,#fffbeb,#fff)}
      .status-confirmed{border-color:#a7f3d0;background:linear-gradient(100deg,#ecfdf5,#fff)}
      .status-rejected{border-color:#fecaca;background:linear-gradient(100deg,#fef2f2,#fff)}
      .payment-action{min-height:46px;border-radius:13px;transition:transform .2s ease,box-shadow .2s ease,background .2s ease}
      .payment-action:hover{transform:translateY(-2px)}
      .payment-primary{background:linear-gradient(105deg,#252b62,#4f46e5 62%,#0f9f78);box-shadow:0 8px 20px rgba(79,70,229,.2)}
      .payment-primary:hover{box-shadow:0 12px 26px rgba(79,70,229,.28)}
      .payment-secondary{background:#fff;border-color:#e2e8f0}
      .payment-foot{padding:12px 8px;color:#78839b}
      @keyframes zynthPaymentEnter{from{opacity:0;transform:translateY(16px) scale(.992)}to{opacity:1;transform:translateY(0) scale(1)}}
      @media(max-width:700px){.payment-shell{padding:18px 12px 38px}.payment-card{border-radius:22px}.payment-hero{padding:24px 18px}.payment-amount{gap:12px;padding:17px}.payment-amount strong{text-align:right}.payment-body{padding:20px 16px}.payment-actions{flex-wrap:wrap}.payment-action{flex:1 1 auto}.payment-reference{align-items:flex-start}.payment-reference-value{font-size:14px}}
      @media(prefers-reduced-motion:reduce){.payment-wrap,.method,.step,.payment-action,.payment-back{animation:none!important;transition:none!important}.method:hover,.step:hover,.payment-action:hover,.payment-back:hover{transform:none}}
    `}</style>

    <div className="payment-wrap">
      <div className="payment-top"><span className="payment-brand">ZYNTH</span><Link href="/dashboard/transactions" className="payment-back"><ArrowLeft size={14}/> Back to activity</Link></div>
      <div className="payment-card">
        <section className="payment-hero">
          <div className="payment-eyebrow">SECURE PAYMENT</div>
          <h1>{settings.deposit_page_title}</h1>
          <p>{settings.deposit_page_subtitle}</p>
          <div className="payment-amount"><span>AMOUNT TO PAY</span><strong>{money(request.total_amount||request.amount)}</strong></div><div className="payment-fee-breakdown"><div><span>Amount credited</span><b>{money(request.amount)}</b></div><div><span>Deposit fee ({Number(request.fee_pct||0)}%)</span><b>+{money(Math.max(0,Number(request.fee_amount||0)-Number(request.fee_fixed_amount||0)))}</b></div>{Number(request.fee_fixed_amount||0)>0&&<div><span>Fixed deposit fee</span><b>+{money(request.fee_fixed_amount)}</b></div>}<div className="payment-fee-total"><span>Total to pay</span><strong>{money(request.total_amount||request.amount)}</strong></div>{Number(request.deposit_boost_amount||0)>0&&<><div><span>Deposit Boost {request.deposit_boost_code?`(${request.deposit_boost_code})`:""} · {Number(request.deposit_boost_pct)}%</span><b style={{color:"#15803d"}}>{request.deposit_boost_applied_at?"+"+money(request.deposit_boost_amount)+" credited":"+"+money(request.deposit_boost_amount)+" after approval"}</b></div><div className="payment-fee-total"><span>Total allocation credit after approval</span><strong style={{color:"#15803d"}}>{money(Number(request.amount)+Number(request.deposit_boost_amount))}</strong></div></>}</div>
          {request.payment_reference&&<div className="payment-reference"><div className="payment-reference-copy"><span className="payment-reference-label">PAYMENT REFERENCE</span><span className="payment-reference-value">{request.payment_reference}</span><span className="payment-reference-help">Copy this reference and paste it into your bank transfer description / narration.</span></div><button className="copy-btn" onClick={()=>copy(request.payment_reference!,"payment-reference")}><Copy size={13}/>{copied==="payment-reference"?"Copied":"Copy"}</button></div>}
        </section>
        <section className="payment-body">
          <div className="payment-notice"><ShieldCheck size={18}/><span>{settings.deposit_page_notice}</span></div>
          <div className="payment-section-title">PAYMENT OPTIONS</div>
          {methods.length?<div className="method-grid">{methods.map(m=><div className="method" key={m.key}>
            <div className="method-head"><span className="method-brand">{m.title}</span><span className="method-tag">AVAILABLE</span></div>
            {m.accountName&&<div className="detail"><span>Account name</span><b>{m.accountName}</b></div>}
            {m.accountNumber&&<div className="detail"><span>Account / wallet</span><b>{m.accountNumber}<button className="copy-btn" onClick={()=>copy(m.accountNumber,"account")}><Copy size={11}/>{copied==="account"?"Copied":"Copy"}</button></b></div>}
            {m.bankName&&<div className="detail"><span>Bank / channel</span><b>{m.bankName}</b></div>}
            {m.extra&&<p className="method-extra">{m.extra}</p>}
          </div>)}</div>:<div className="payment-notice"><WalletCards size={18}/><span>Payment instructions have not been configured yet. Please contact support before paying.</span></div>}
          <div className="payment-section-title">HOW TO COMPLETE IT</div>
          <p className="copy" style={{color:"#64748b",fontSize:13,lineHeight:1.6,whiteSpace:"pre-line"}}>{settings.deposit_instructions}</p>
          <div className="payment-steps">
            <div className="step"><span className="step-num">01</span><b>Pay the exact amount</b><span>Pay the total shown above. Your credited amount and the ZYNTH fee are separated for clarity.</span></div>
            <div className="step"><span className="step-num">02</span><b>Use your reference</b><span>Paste the payment reference above into your bank transfer description / narration.</span></div>
            <div className="step"><span className="step-num">03</span><b>Complete your payment</b><span>Once your payment is verified, your deposit is automatically invested into the selected strategy and your position becomes active.</span></div>
          </div>
          <div className={`status-box status-${request.status}`}>
            {confirmed?<CheckCircle2/>:rejected||cancelled?<ExternalLink/>:<Clock3/>}
            <div><b>{confirmed?"Investment activated":rejected?"Payment request unavailable":cancelled?"Payment request cancelled":"Payment request received"}</b><span>Request {request.reference} · {new Date(request.created_at).toLocaleString("en-NG")}</span>{request.admin_note&&<span>{request.admin_note}</span>}</div>
          </div>
          <div className="payment-actions">
            <Link className="payment-action payment-primary" href={returnTo}>{confirmed?"View investment":"Return to investment"} <ArrowRight size={15}/></Link>
            {request.status==="pending"&&<button className="payment-action payment-secondary" onClick={cancelRequest}>Cancel request</button>}
            <Link className="payment-action payment-secondary" href="/dashboard/transactions">View activity</Link>
          </div>
          <div className="payment-foot">Never share your password, OTP or authentication code with anyone claiming to be support.</div>
        </section>
      </div>
    </div>
  </main>
}