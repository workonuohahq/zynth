"use client";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {Activity,ArrowDownUp,ArrowRight,ArrowUpRight,BarChart3,Globe2,RefreshCw,ShieldCheck,Wifi,WifiOff} from "lucide-react";

type ScanData={scannedAt?:string;markets:any[];derivatives:any[];books:any[];opportunities:any[];warnings:string[];discovery?:{spotPages:number;spotMarkets:number;derivativesMarkets:number}};
const empty:ScanData={markets:[],derivatives:[],books:[],opportunities:[],warnings:[]};
const money=(n:any)=>Number(n||0).toLocaleString("en-US",{maximumFractionDigits:6});
const time=(v?:string)=>v?new Date(v).toLocaleTimeString("en-NG",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"—";

export default function TraderPage(){
 const[data,setData]=useState<ScanData>(empty);
 const[loading,setLoading]=useState(true);
 const[refreshing,setRefreshing]=useState(false);
 const[error,setError]=useState("");
 const[tab,setTab]=useState("overview");
 const scan=useCallback(async(manual=false)=>{
  if(manual)setRefreshing(true);
  try{
   const r=await fetch("/api/trader/arbi-scan",{cache:"no-store"});
   const j=await r.json();
   if(!r.ok)throw new Error(j.error||"Market scan is unavailable.");
   setData({...empty,...j});
   setError("");
  }catch(e:any){setError(e?.message||"Unable to load market data.");}
  finally{setLoading(false);setRefreshing(false);}
 },[]);
 useEffect(()=>{scan();const timer=window.setInterval(()=>scan(),30000);return()=>window.clearInterval(timer)},[scan]);
 const books=data.books||[];
 const spotBooks=books.filter((x:any)=>x.type==="spot"&&x.status==="online");
 const perpBooks=books.filter((x:any)=>x.type==="perpetual"&&x.status==="online");
 const verified=(data.opportunities||[]).filter((x:any)=>x.type==="spot"&&x.netEdgePct>0);
 const best=verified[0];
 const tabs=[["overview","Overview"],["exchanges","Global exchanges"],["opportunities","Arbitrage"],["derivatives","Perpetuals"]];
 return <section className="dashboard-content"><div className="arbi-shell">
  <header className="arbi-hero">
   <div><div className="arbi-kicker"><span>ZYNTH / TRADERS</span><i><ShieldCheck size={11}/> READ-ONLY INTELLIGENCE</i></div><h1>XRP Arbitrage Intelligence</h1><p>Discover XRP markets across global exchanges, verify live order books and rank price differences after estimated trading costs. No exchange accounts or API keys required.</p></div>
   <div className="arbi-hero-actions"><button className="arbi-button primary" onClick={()=>scan(true)} disabled={refreshing}><RefreshCw size={14} className={refreshing?"arbi-refreshing":""}/>{refreshing?"Scanning…":"Refresh markets"}</button><Link className="arbi-button" href="/trader/portfolio">Portfolio reporting <ArrowRight size={13}/></Link></div>
  </header>
  {error&&<div className="arbi-warning arbi-error">{error} · Showing the last successful scan if available.</div>}
  {data.warnings?.map((w,i)=><div className="arbi-warning" key={i}>{w}</div>)}
  <div className="arbi-stats">
   <div className="arbi-stat"><span>Research capital</span><strong>₦10,000</strong><small>Reference only · no funds connected</small></div>
   <div className="arbi-stat"><span>Spot markets discovered</span><strong>{data.markets.length.toLocaleString()}</strong><small>CoinGecko market directory</small></div>
   <div className="arbi-stat"><span>Live spot order books</span><strong>{spotBooks.length}</strong><small>Direct exchange verification</small></div>
   <div className="arbi-stat"><span>Perpetual order books</span><strong>{perpBooks.length}</strong><small>Direct contract feeds</small></div>
   <div className="arbi-stat"><span>Positive spot net spreads</span><strong className={verified.length?"arbi-positive":""}>{verified.length}</strong><small>After estimated fees</small></div>
  </div>
  </div>
  <div className="arbi-tabs">{tabs.map(([id,label])=><button key={id} className={tab===id?"active":""} onClick={()=>setTab(id)}>{label}</button>)}</div>
  {tab==="overview"&&<div className="arbi-layout">
   <section className="arbi-panel">
    <div className="arbi-panel-head"><div><span className="arbi-eyebrow">LIVE OPPORTUNITY RANKING</span><h2>Best order-book-confirmed XRP spreads</h2><p>Cross-exchange comparisons use order-book depth for a sample 5-unit quote notional. Fee estimates are not your personal exchange fee tier.</p></div><span className="arbi-pill">{data.opportunities.length} candidates</span></div>
    {loading?<div className="arbi-empty">Discovering XRP markets and exchange order books…</div>:data.opportunities.length?<div className="arbi-opportunities">{data.opportunities.slice(0,8).map((o:any,i:number)=><article className="arbi-opportunity" key={o.key||i}><div><h3>{o.buyExchange} <ArrowRight size={11}/> {o.sellExchange}</h3><p>{o.instrument} · {o.type==="spot"?"Spot arbitrage":"Perpetual spread (funding excluded)"} · {o.quote}</p></div><div><span>Gross spread</span><b>{o.grossEdgePct.toFixed(3)}%</b></div><div><span>Estimated net</span><b className={o.netEdgePct>0?"arbi-positive":"arbi-negative"}>{o.netEdgePct.toFixed(3)}%</b></div><div><span>Sample net P/L</span><b>{money(o.netProfit)} {o.quote}</b></div></article>)}</div>:<div className="arbi-empty">No positive order-book spread is currently detected. The scanner will keep checking.</div>}
   </section>
   <aside className="arbi-panel">
    <div className="arbi-panel-head"><div><span className="arbi-eyebrow">SYSTEM HEALTH</span><h2>Market coverage</h2></div><Activity size={17}/></div>
    <div className="arbi-side-list">
     <div className="arbi-side-row"><span>Spot directory</span><strong>{data.discovery?.spotPages||0} pages scanned</strong></div>
     <div className="arbi-side-row"><span>Direct spot venues</span><strong>{spotBooks.length} / 8 online</strong></div>
     <div className="arbi-side-row"><span>Direct perpetual venues</span><strong>{perpBooks.length} / 2 online</strong></div>
     <div className="arbi-side-row"><span>Last successful scan</span><strong>{time(data.scannedAt)}</strong></div>
     <div className="arbi-side-row"><span>Scan mode</span><strong>Public endpoints only</strong></div>
    </div>
    <div className="arbi-warning">Exchange directory prices are discovery data. Direct order-book feeds confirm prices, not guaranteed fills. Exchange minimum orders, account-specific fee tiers, stablecoin conversion and transfer costs are not fully verified. Perpetual spreads exclude funding and margin costs.</div>
   </aside>
  </div>}
  {tab==="exchanges"&&<section className="arbi-panel"><div className="arbi-panel-head"><div><span className="arbi-eyebrow">GLOBAL MARKET DISCOVERY</span><h2>Discovered XRP spot markets</h2><p>Markets are discovered from multiple CoinGecko pages. Direct API verification is shown separately.</p></div><Globe2 size={18}/></div><div className="arbi-table-wrap"><table className="arbi-table"><thead><tr><th>Exchange</th><th>Pair</th><th>Last price</th><th>24h volume USD</th><th>Spread</th><th>Verification</th></tr></thead><tbody>{data.markets.map((m:any,i:number)=><tr key={m.key||i}><td><strong>{m.exchange}</strong><div className="arbi-muted">{m.trustScore||"Trust not rated"}</div></td><td>{m.pair}</td><td>{m.last?money(m.last):"—"}</td><td>{m.volumeUsd?money(m.volumeUsd):"—"}</td><td>{m.spreadPct!=null?m.spreadPct.toFixed(3)+"%":"—"}</td><td><span className={"arbi-pill "+(m.verified?"good":"warn")}>{m.verified?"Direct feed":"Directory only"}</span></td></tr>)}</tbody></table></div>{!data.markets.length&&<div className="arbi-empty">No directory markets returned. Check API availability or refresh.</div>}<div className="arbi-panel-head" style={{marginTop:20}}><div><span className="arbi-eyebrow">DIRECT CONNECTOR HEALTH</span><h2>Live order-book connections</h2><p>Direct prices are verified independently from the exchange directory.</p></div></div><div className="arbi-side-list">{data.books.map((b:any)=><div className="arbi-side-row" key={b.exchange+"-"+b.type}><span><strong>{b.exchange}</strong><small className="arbi-muted"> · {b.type} · {b.instrument}</small></span><span className={"arbi-pill "+(b.status==="online"?"good":"warn")}>{b.status}</span></div>)}</div></section>}
  {tab==="opportunities"&&<section className="arbi-panel"><div className="arbi-panel-head"><div><span className="arbi-eyebrow">ORDER-BOOK PRICE COMPARISON</span><h2>Arbitrage candidates</h2><p>Buy at the ask, sell at the bid. Net edge deducts an estimated 0.10% taker fee on each leg.</p></div><ArrowDownUp size={18}/></div><div className="arbi-table-wrap"><table className="arbi-table"><thead><tr><th>Market type</th><th>Buy venue / ask</th><th>Sell venue / bid</th><th>Gross edge</th><th>Net edge</th><th>Sample net</th></tr></thead><tbody>{data.opportunities.map((o:any,i:number)=><tr key={o.key||i}><td>{o.type}</td><td>{o.buyExchange}<div className="arbi-muted">{money(o.buyPrice)} {o.quote}</div></td><td>{o.sellExchange}<div className="arbi-muted">{money(o.sellPrice)} {o.quote}</div></td><td>{o.grossEdgePct.toFixed(3)}%</td><td className={o.netEdgePct>0?"arbi-positive":"arbi-negative"}><strong>{o.netEdgePct.toFixed(3)}%</strong></td><td>{money(o.netProfit)} {o.quote}</td></tr>)}</tbody></table></div>{!data.opportunities.length&&<div className="arbi-empty">No cross-exchange order-book spreads currently pass the depth check.</div>}</section>}
  {tab==="derivatives"&&<section className="arbi-panel"><div className="arbi-panel-head"><div><span className="arbi-eyebrow">XRP PERPETUAL MARKETS</span><h2>Discovered derivatives</h2><p>Aggregator data is indicative; contract terms and funding must be verified at the venue.</p></div><BarChart3 size={18}/></div><div className="arbi-table-wrap"><table className="arbi-table"><thead><tr><th>Exchange</th><th>Contract</th><th>Price</th><th>24h volume</th><th>Basis</th><th>Funding</th></tr></thead><tbody>{data.derivatives.map((d:any,i:number)=><tr key={d.key||i}><td><strong>{d.exchange}</strong></td><td>{d.symbol}</td><td>{d.price?money(d.price):"—"}</td><td>{d.volume?money(d.volume):"—"}</td><td>{d.basis!=null?Number(d.basis).toFixed(3)+"%":"—"}</td><td>{d.funding!=null?Number(d.funding).toFixed(5)+"%":"—"}</td></tr>)}</tbody></table></div>{!data.derivatives.length&&<div className="arbi-empty">No XRP perpetual listings returned by the derivatives directory.</div>}</section>}
  <footer className="arbi-warning">Research scanner only. It does not place orders, move funds or connect exchange accounts. Spot net estimates use sample order-book depth and estimated fees. Perpetual spreads exclude funding, margin and contract-specific costs. Exchange minimum orders and account-specific fees must be checked before any real trade.</footer>
 </div></section>;
}
