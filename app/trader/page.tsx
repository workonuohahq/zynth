"use client";
import {useCallback,useEffect,useState} from "react";
import {Activity,ArrowDownUp,ArrowRight,BarChart3,Globe2,RefreshCw,ShieldCheck} from "lucide-react";

type ScanData={scannedAt?:string;markets:any[];derivatives:any[];books:any[];opportunities:any[];warnings:string[];discovery?:{spotPages:number;spotMarkets:number;derivativesMarkets:number}};
const empty:ScanData={markets:[],derivatives:[],books:[],opportunities:[],warnings:[]};
const money=(n:any)=>Number(n||0).toLocaleString("en-US",{maximumFractionDigits:8});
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
 const verified=(data.opportunities||[]).filter((x:any)=>x.netEdgePct>=0.15);
 const normalizeExchange=(value:any)=>{const key=String(value||"").toLowerCase().replace(/[^a-z0-9]/g,"");if(key==="coinbaseexchange"||key==="coinbasepro")return "coinbase";if(key==="cryptocomexchange")return "cryptocom";return key;};
 const directBookFor=(market:any)=>data.books.find((b:any)=>b.type==="spot"&&b.status==="online"&&normalizeExchange(b.exchange)===normalizeExchange(market.exchange)&&b.instrument===market.pair);
 const tabs=[["overview","Overview"],["exchanges","Global exchanges"],["opportunities","Arbitrage"],["derivatives","Perpetuals"]];
 return <section className="dashboard-content"><div className="arbi-shell">
  <header className="arbi-hero">
   <div><div className="arbi-kicker"><span>ZYNTH / TRADERS</span><i><ShieldCheck size={11}/> READ-ONLY INTELLIGENCE</i></div><h1>XRP Arbitrage Intelligence</h1><p>Continuously monitor XRP spot and perpetual markets, compare live order books and notify Traders when a qualifying spread appears. View-only intelligence — no trading or exchange connection.</p></div>
   <div className="arbi-hero-actions"><button className="arbi-button primary" onClick={()=>scan(true)} disabled={refreshing}><RefreshCw size={14} className={refreshing?"arbi-refreshing":""}/>{refreshing?"Scanning…":"Refresh markets"}</button></div>
  </header>
  {error&&<div className="arbi-warning arbi-error">{error} · Showing the last successful scan if available.</div>}
  {data.warnings?.map((w,i)=><div className="arbi-warning" key={i}>{w}</div>)}
  <div className="arbi-stats">
   
   <div className="arbi-stat"><span>Spot markets discovered</span><strong>{data.markets.length.toLocaleString()}</strong><small>CoinGecko market directory</small></div>
   <div className="arbi-stat"><span>Live spot order books</span><strong>{spotBooks.length}</strong><small>Direct exchange verification</small></div>
   <div className="arbi-stat"><span>Perpetual order books</span><strong>{perpBooks.length}</strong><small>Direct contract feeds</small></div>
   <div className="arbi-stat"><span>Qualifying alert spreads</span><strong className={verified.length?"arbi-positive":""}>{verified.length}</strong><small>At least 0.15% estimated net edge</small></div>
   </div>
   <div className="arbi-tabs">{tabs.map(([id,label])=><button key={id} className={tab===id?"active":""} onClick={()=>setTab(id)}>{label}</button>)}</div>
  {tab==="overview"&&<div className="arbi-layout">
   <section className="arbi-panel">
    <div className="arbi-panel-head"><div><span className="arbi-eyebrow">LIVE OPPORTUNITY RANKING</span><h2>Best depth-adjusted XRP spreads</h2><p>Spot spreads use volume-weighted prices across the full visible order-book depth; perpetual spreads use top-of-book prices because contract sizes are not consistently comparable. Estimated net edge deducts conservative venue-specific taker-fee assumptions. Actual account fees may differ. Alert threshold: 0.15% net.</p></div><span className="arbi-pill">{data.opportunities.length} candidates</span></div>
    {loading?<div className="arbi-empty">Discovering XRP markets and exchange order books…</div>:data.opportunities.length?<div className="arbi-opportunities">{data.opportunities.slice(0,8).map((o:any,i:number)=><article className="arbi-opportunity" key={o.key||i}><div><h3>{o.buyExchange} <ArrowRight size={11}/> {o.sellExchange}</h3><p>{o.instrument} · {o.type==="spot"?"Spot arbitrage":"Perpetual spread (funding excluded)"} · {o.quote}</p></div><div><span>Gross spread</span><b>{o.grossEdgePct.toFixed(3)}%</b></div><div><span>Estimated net</span><b className={o.netEdgePct>0?"arbi-positive":"arbi-negative"}>{o.netEdgePct.toFixed(3)}%</b></div><div><span>Buy ask / sell bid</span><b>{money(o.buyPrice)} / {money(o.sellPrice)} {o.quote}</b></div></article>)}</div>:<div className="arbi-empty">No fee-positive arbitrage opportunity is currently detected. The scanner will keep checking.</div>}
   </section>
   <aside className="arbi-panel">
    <div className="arbi-panel-head"><div><span className="arbi-eyebrow">SYSTEM HEALTH</span><h2>Market coverage</h2></div><Activity size={17}/></div>
    <div className="arbi-side-list">
     <div className="arbi-side-row"><span>Spot directory</span><strong>{data.discovery?.spotPages||0} pages scanned</strong></div>
     <div className="arbi-side-row"><span>Direct spot venues</span><strong>{spotBooks.length} / 12 online</strong></div>
     <div className="arbi-side-row"><span>Direct perpetual venues</span><strong>{perpBooks.length} / 6 online</strong></div>
     <div className="arbi-side-row"><span>Last successful scan</span><strong>{time(data.scannedAt)}</strong></div>
     <div className="arbi-side-row"><span>Scan mode</span><strong>Public endpoints only</strong></div>
    </div>
    <div className="arbi-warning">Exchange directory prices are discovery data. Direct order books are snapshots, not guaranteed fills. Spot comparisons include displayed depth; perpetual comparisons are top-of-book only because contract multipliers differ. Exchange minimums, exact account fee tiers, stablecoin conversion, transfers, funding and margin costs are not fully verified.</div>
   </aside>
  </div>}
  {tab==="exchanges"&&<section className="arbi-panel"><div className="arbi-panel-head"><div><span className="arbi-eyebrow">GLOBAL MARKET DISCOVERY</span><h2>Discovered XRP spot markets</h2><p>CoinGecko last prices are directory snapshots. Direct bid/ask prices are fetched independently and are the only prices used by the arbitrage calculator; small differences can occur from update timing.</p></div><Globe2 size={18}/></div><div className="arbi-table-wrap"><table className="arbi-table"><thead><tr><th>Exchange</th><th>Pair</th><th>CoinGecko last</th><th>Direct bid / ask</th><th>24h volume USD</th><th>Directory spread</th><th>Verification</th></tr></thead><tbody>{data.markets.map((m:any,i:number)=>{const direct=directBookFor(m);return <tr key={m.key||i}><td><strong>{m.exchange}</strong><div className="arbi-muted">{m.trustScore||"Trust not rated"}</div></td><td>{m.pair}</td><td>{m.last?money(m.last):"—"}{m.marketFetchedAt&&<div className="arbi-muted">Fetched {time(m.marketFetchedAt)}</div>}{m.isStale&&<div className="arbi-muted">Stale directory data</div>}{m.isAnomaly&&<div className="arbi-muted">Anomaly flagged</div>}</td><td>{direct?<>{money(direct.bestBid)} / {money(direct.bestAsk)}<div className="arbi-muted">Observed {time(direct.observedAt)}</div></>:"—"}</td><td>{m.volumeUsd?money(m.volumeUsd):"—"}</td><td>{m.spreadPct!=null?m.spreadPct.toFixed(3)+"%":"—"}</td><td><span className={"arbi-pill "+(direct?"good":"warn")}>{direct?"Live order book":"Directory only"}</span></td></tr>})}</tbody></table></div>{!data.markets.length&&<div className="arbi-empty">No directory markets returned. Check API availability or refresh.</div>}<div className="arbi-panel-head" style={{marginTop:20}}><div><span className="arbi-eyebrow">DIRECT CONNECTOR HEALTH</span><h2>Live order-book connections</h2><p>Direct prices are verified independently from the exchange directory.</p></div></div><div className="arbi-side-list">{data.books.map((b:any)=><div className="arbi-side-row" key={b.exchange+"-"+b.type}><span><strong>{b.exchange}</strong><small className="arbi-muted"> · {b.type} · {b.instrument}</small></span><span className={"arbi-pill "+(b.status==="online"?"good":"warn")}>{b.status}</span></div>)}</div></section>}
  {tab==="opportunities"&&<section className="arbi-panel"><div className="arbi-panel-head"><div><span className="arbi-eyebrow">ORDER-BOOK PRICE COMPARISON</span><h2>Arbitrage candidates</h2><p>Spot comparisons use the same XRP quantity across both visible books and calculate volume-weighted execution prices. Perpetual comparisons use top-of-book prices; contract multipliers and funding are not normalized. Estimated venue fees are indicative. Notifications trigger at 0.15% net edge or higher.</p></div><ArrowDownUp size={18}/></div><div className="arbi-table-wrap"><table className="arbi-table"><thead><tr><th>Market type</th><th>Buy venue / ask</th><th>Sell venue / bid</th><th>Price method</th><th>Gross edge</th><th>Buy / sell fee estimate</th><th>Net edge</th></tr></thead><tbody>{data.opportunities.map((o:any,i:number)=><tr key={o.key||i}><td>{o.type}</td><td>{o.buyExchange}<div className="arbi-muted">{money(o.buyPrice)} {o.quote}</div></td><td>{o.sellExchange}<div className="arbi-muted">{money(o.sellPrice)} {o.quote}</div></td><td>{o.depthMode==="full-visible-spot-book"?"Full visible depth / VWAP":"Top of book only"}</td><td>{o.grossEdgePct.toFixed(3)}%</td><td>{Number(o.buyFeePct).toFixed(3)}% / {Number(o.sellFeePct).toFixed(3)}%</td><td className={o.netEdgePct>0?"arbi-positive":"arbi-negative"}><strong>{o.netEdgePct.toFixed(3)}%</strong></td></tr>)}</tbody></table></div>{!data.opportunities.length&&<div className="arbi-empty">No fee-positive cross-exchange arbitrage opportunities are currently detected.</div>}</section>}
  {tab==="derivatives"&&<section className="arbi-panel"><div className="arbi-panel-head"><div><span className="arbi-eyebrow">XRP PERPETUAL MARKETS</span><h2>Discovered derivatives</h2><p>Aggregator data is indicative; contract terms and funding must be verified at the venue.</p></div><BarChart3 size={18}/></div><div className="arbi-table-wrap"><table className="arbi-table"><thead><tr><th>Exchange</th><th>Contract</th><th>Price</th><th>24h volume</th><th>Basis</th><th>Funding</th></tr></thead><tbody>{data.derivatives.map((d:any,i:number)=><tr key={d.key||i}><td><strong>{d.exchange}</strong></td><td>{d.symbol}</td><td>{d.price?money(d.price):"—"}</td><td>{d.volume?money(d.volume):"—"}</td><td>{d.basis!=null?Number(d.basis).toFixed(3)+"%":"—"}</td><td>{d.funding!=null?Number(d.funding).toFixed(5)+"%":"—"}</td></tr>)}</tbody></table></div>{!data.derivatives.length&&<div className="arbi-empty">No XRP perpetual listings returned by the derivatives directory.</div>}</section>}
  <footer className="arbi-warning">View-only market intelligence. ZYNTH does not place orders, move funds or connect exchange accounts. Net spread estimates use conservative indicative venue-specific taker fees and are not guaranteed fills. Perpetual comparisons are top-of-book only and exclude funding, margin and contract-specific costs; spot comparisons include visible depth but exclude transfer and withdrawal costs.</footer>
 </div></section>;
}
