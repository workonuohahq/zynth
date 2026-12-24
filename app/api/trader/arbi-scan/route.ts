import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const dynamic="force-dynamic";
export const revalidate=0;

type Level={price:number;size:number};
type Adapter={name:string;type:"spot"|"perpetual";quote:string;url:string;parse:(data:any)=>{bids:any[];asks:any[]}};
const levels=(rows:any[]):Level[] => (Array.isArray(rows)?rows:[]).map((row:any)=>({price:Number(Array.isArray(row)?row[0]:row?.p??row?.price),size:Number(Array.isArray(row)?row[1]:row?.s??row?.size)})).filter((x:Level)=>Number.isFinite(x.price)&&x.price>0&&Number.isFinite(x.size)&&x.size>0);
const adapters:Adapter[]=[
 {name:"Binance",type:"spot",quote:"USDT",url:"https://api.binance.com/api/v3/depth?symbol=XRPUSDT&limit=50",parse:d=>({bids:d.bids,asks:d.asks})},
 {name:"OKX",type:"spot",quote:"USDT",url:"https://www.okx.com/api/v5/market/books?instId=XRP-USDT&sz=50",parse:d=>({bids:d.data?.[0]?.bids,asks:d.data?.[0]?.asks})},
 {name:"Bybit",type:"spot",quote:"USDT",url:"https://api.bybit.com/v5/market/orderbook?category=spot&symbol=XRPUSDT&limit=50",parse:d=>({bids:d.result?.b,asks:d.result?.a})},
 {name:"Kraken",type:"spot",quote:"USD",url:"https://api.kraken.com/0/public/Depth?pair=XRPUSD&count=50",parse:d=>{const x=Object.values(d.result||{})[0] as any;return {bids:x?.bids,asks:x?.asks}}},
 {name:"Coinbase",type:"spot",quote:"USD",url:"https://api.exchange.coinbase.com/products/XRP-USD/book?level=2",parse:d=>({bids:d.bids,asks:d.asks})},
 {name:"Gate.io",type:"spot",quote:"USDT",url:"https://api.gateio.ws/api/v4/spot/order_book?currency_pair=XRP_USDT&limit=50",parse:d=>({bids:d.bids,asks:d.asks})},
 {name:"KuCoin",type:"spot",quote:"USDT",url:"https://api.kucoin.com/api/v3/market/orderbook/level2_20?symbol=XRP-USDT",parse:d=>({bids:d.data?.bids,asks:d.data?.asks})},
 {name:"MEXC",type:"spot",quote:"USDT",url:"https://api.mexc.com/api/v3/depth?symbol=XRPUSDT&limit=50",parse:d=>({bids:d.bids,asks:d.asks})},
 {name:"Binance USD-M",type:"perpetual",quote:"USDT",url:"https://fapi.binance.com/fapi/v1/depth?symbol=XRPUSDT&limit=50",parse:d=>({bids:d.bids,asks:d.asks})},
 {name:"Bybit Linear",type:"perpetual",quote:"USDT",url:"https://api.bybit.com/v5/market/orderbook?category=linear&symbol=XRPUSDT&limit=50",parse:d=>({bids:d.result?.b,asks:d.result?.a})}
];

async function json(url:string,cacheSeconds?:number){
 const init:any={signal:AbortSignal.timeout(8000)};
 if(cacheSeconds)init.next={revalidate:cacheSeconds};else init.cache="no-store";
 const response=await fetch(url,init);
 if(!response.ok)throw new Error("HTTP "+response.status);
 return response.json();
}
function buyForQuote(asks:Level[],quote:number){
 let left=quote,base=0,spent=0;
 for(const level of asks){const take=Math.min(left,level.price*level.size);if(take<=0)continue;base+=take/level.price;spent+=take;left-=take;if(left<=1e-8)break;}
 return left>0.000001?null:{base,spent};
}
function sellBase(bids:Level[],base:number){
 let left=base,received=0;
 for(const level of bids){const take=Math.min(left,level.size);if(take<=0)continue;received+=take*level.price;left-=take;if(left<=1e-8)break;}
 return left>0.000001?null:received;
}
function sumDepth(rows:Level[]){return rows.slice(0,20).reduce((s,x)=>s+x.price*x.size,0);}
async function getBook(a:Adapter){
 try{
  const raw=await json(a.url,3);
  const parsed=a.parse(raw);
  const bids=levels(parsed.bids).sort((x,y)=>y.price-x.price);
  const asks=levels(parsed.asks).sort((x,y)=>x.price-y.price);
  if(!bids.length||!asks.length)throw new Error("Empty order book");
  return {exchange:a.name,type:a.type,quote:a.quote,instrument:"XRP/"+a.quote,bids,asks,bestBid:bids[0].price,bestAsk:asks[0].price,bidDepth:sumDepth(bids),askDepth:sumDepth(asks),status:"online",updatedAt:new Date().toISOString()};
 }catch(e:any){return {exchange:a.name,type:a.type,quote:a.quote,instrument:"XRP/"+a.quote,status:"offline",error:e?.message||"Unavailable"};}
}
function opportunities(books:any[]){
 const usable=books.filter(x=>x.status==="online");
 const output:any[]=[];
 const fee=0.001;
 for(const type of ["spot","perpetual"]){
  const group=usable.filter(x=>x.type===type);
  for(const buy of group)for(const sell of group){
   if(buy.exchange===sell.exchange||buy.quote!==sell.quote)continue;
   const bought=buyForQuote(buy.asks,5);
   if(!bought)continue;
   const proceeds=sellBase(sell.bids,bought.base);
   if(proceeds===null)continue;
   const gross=(proceeds/bought.spent-1)*100;
   if(gross<=0)continue;
   const netProceeds=proceeds*(1-fee);
   const totalCost=bought.spent*(1+fee);
   const netProfit=netProceeds-totalCost;
   const netEdgePct=(netProfit/totalCost)*100;
   output.push({key:type+"|"+buy.exchange+"|"+sell.exchange+"|"+buy.quote,type,buyExchange:buy.exchange,sellExchange:sell.exchange,quote:buy.quote,instrument:"XRP/"+buy.quote,buyPrice:buy.bestAsk,sellPrice:sell.bestBid,grossEdgePct:gross,netEdgePct,netProfit,sampleNotional:bought.spent,feeAssumption:"0.10% per leg",buyDepth:buy.askDepth,sellDepth:sell.bidDepth});
  }
 }
 return output.sort((a,b)=>b.netEdgePct-a.netEdgePct).slice(0,100);
}
function cleanMarket(t:any,verifiedNames:Set<string>){
 const exchange=t.market?.name||t.market?.identifier||"Unknown exchange";
 return {key:[t.market?.identifier,t.base,t.target].join("|"),exchange,pair:String(t.base||"XRP")+"/"+String(t.target||""),last:Number(t.last)||null,volumeUsd:Number(t.converted_volume?.usd)||null,spreadPct:Number.isFinite(Number(t.bid_ask_spread_percentage))?Number(t.bid_ask_spread_percentage):null,trustScore:t.trust_score||null,tradeUrl:t.trade_url||null,verified:verifiedNames.has(String(t.market?.name||"").toLowerCase())||verifiedNames.has(String(t.market?.identifier||"").toLowerCase())};
}
export async function GET(){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return NextResponse.json({error:"Authentication required."},{status:401});
 const [{data:account},{data:hasTrader,error:roleError}]=await Promise.all([
  supabase.from("users").select("account_status").eq("id",user.id).maybeSingle(),
  supabase.rpc("zynth_has_role",{p_user_id:user.id,p_role_key:"trader"})
 ]);
 const {data:hasAdmin}=await supabase.rpc("zynth_has_role",{p_user_id:user.id,p_role_key:"admin"});
 if(account?.account_status!=="active"||roleError||(!hasTrader&&!hasAdmin))return NextResponse.json({error:"Trader access required."},{status:403});
 const warnings:string[]=[];
 const pageResults=await Promise.allSettled([1,2,3,4,5,6,7,8,9,10].map(page=>json("https://api.coingecko.com/api/v3/coins/ripple/tickers?order=volume_desc&depth=true&per_page=100&page="+page+"&include_exchange_logo=false",60)));
 const tickers:any[]=[];
 let spotPages=0;
 for(const result of pageResults){if(result.status==="fulfilled"){spotPages++;tickers.push(...(Array.isArray(result.value?.tickers)?result.value.tickers:[]));}else warnings.push("Some CoinGecko spot-market pages could not be reached; exchange discovery is partial.");}
 const derivativeResult=await Promise.allSettled([json("https://api.coingecko.com/api/v3/derivatives?include_tickers=unexpired",60)]);
 let derivativeRows:any[]=[];
 if(derivativeResult[0].status==="fulfilled"&&Array.isArray(derivativeResult[0].value))derivativeRows=derivativeResult[0].value;
 else warnings.push("The derivatives directory is temporarily unavailable.");
 const xrpTickers=tickers.filter(t=>String(t.base||"").toUpperCase()==="XRP"&&Number(t.last)>0);
 const books=await Promise.all(adapters.map(getBook));
 const verifiedNames=new Set(books.filter(x=>x.status==="online").map(x=>x.exchange.toLowerCase()));
 const markets=xrpTickers.map(t=>cleanMarket(t,verifiedNames)).sort((a,b)=>(b.volumeUsd||0)-(a.volumeUsd||0));
 const derivatives=derivativeRows.filter((d:any)=>[d.index_id,d.symbol,d.market].join(" ").toLowerCase().includes("xrp")).map((d:any)=>({key:[d.market,d.symbol,d.index_id].join("|"),exchange:d.market||"Unknown",symbol:d.symbol||d.index_id||"XRP perpetual",price:Number(d.price)||null,volume:Number(d.volume_24h)||null,basis:Number.isFinite(Number(d.basis))?Number(d.basis):null,funding:Number.isFinite(Number(d.funding_rate))?Number(d.funding_rate):null})).sort((a:any,b:any)=>(b.volume||0)-(a.volume||0));
 const ranked=opportunities(books);
 return NextResponse.json({scannedAt:new Date().toISOString(),markets,derivatives,books:books.map(({bids,asks,...rest}:any)=>rest),opportunities:ranked,warnings,discovery:{spotPages,spotMarkets:markets.length,derivativesMarkets:derivatives.length}},{headers:{"Cache-Control":"private, no-store, max-age=0"}});
}
