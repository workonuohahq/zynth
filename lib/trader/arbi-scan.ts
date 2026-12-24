export type BookLevel={price:number;size:number};
export type MarketBook={
 exchange:string;type:"spot"|"perpetual";quote:string;instrument:string;
 bids:BookLevel[];asks:BookLevel[];bestBid:number;bestAsk:number;
 status:"online"|"offline";observedAt?:string;error?:string;
};
type Adapter={name:string;type:"spot"|"perpetual";quote:string;url:string;parse:(data:any)=>{bids:any[];asks:any[]}};
const levels=(rows:any[]):BookLevel[] => (Array.isArray(rows)?rows:[]).map((row:any)=>({price:Number(Array.isArray(row)?row[0]:row?.p??row?.price),size:Number(Array.isArray(row)?row[1]:row?.s??row?.size)})).filter((x:BookLevel)=>Number.isFinite(x.price)&&x.price>0&&Number.isFinite(x.size)&&x.size>0);
const adapters:Adapter[]=[
 {name:"Binance",type:"spot",quote:"USDT",url:"https://api.binance.com/api/v3/depth?symbol=XRPUSDT&limit=50",parse:d=>({bids:d.bids,asks:d.asks})},
 {name:"OKX",type:"spot",quote:"USDT",url:"https://www.okx.com/api/v5/market/books?instId=XRP-USDT&sz=50",parse:d=>({bids:d.data?.[0]?.bids,asks:d.data?.[0]?.asks})},
 {name:"Bybit",type:"spot",quote:"USDT",url:"https://api.bybit.com/v5/market/orderbook?category=spot&symbol=XRPUSDT&limit=50",parse:d=>({bids:d.result?.b,asks:d.result?.a})},
 {name:"Kraken",type:"spot",quote:"USD",url:"https://api.kraken.com/0/public/Depth?pair=XRPUSD&count=50",parse:d=>{const x=Object.values(d.result||{})[0] as any;return {bids:x?.bids,asks:x?.asks}}},
 {name:"Coinbase",type:"spot",quote:"USD",url:"https://api.exchange.coinbase.com/products/XRP-USD/book?level=2",parse:d=>({bids:d.bids,asks:d.asks})},
 {name:"Gate.io",type:"spot",quote:"USDT",url:"https://api.gateio.ws/api/v4/spot/order_book?currency_pair=XRP_USDT&limit=50",parse:d=>({bids:d.bids,asks:d.asks})},
 {name:"KuCoin",type:"spot",quote:"USDT",url:"https://api.kucoin.com/api/v1/market/orderbook/level2_100?symbol=XRP-USDT",parse:d=>({bids:d.data?.bids,asks:d.data?.asks})},
 {name:"MEXC",type:"spot",quote:"USDT",url:"https://api.mexc.com/api/v3/depth?symbol=XRPUSDT&limit=50",parse:d=>({bids:d.bids,asks:d.asks})},
 {name:"Bitget",type:"spot",quote:"USDT",url:"https://api.bitget.com/api/v2/spot/market/orderbook?symbol=XRPUSDT&type=step0&limit=50",parse:d=>({bids:d.data?.bids,asks:d.data?.asks})},
 {name:"HTX",type:"spot",quote:"USDT",url:"https://api.huobi.pro/market/depth?symbol=xrpusdt&type=step0",parse:d=>({bids:d.tick?.bids,asks:d.tick?.asks})},
 {name:"Bitstamp",type:"spot",quote:"USD",url:"https://www.bitstamp.net/api/v2/order_book/xrpusd/",parse:d=>({bids:d.bids,asks:d.asks})},
 {name:"Crypto.com",type:"spot",quote:"USDT",url:"https://api.crypto.com/exchange/v1/public/get-book?instrument_name=XRP_USDT&depth=50",parse:d=>({bids:d.result?.data?.[0]?.bids,asks:d.result?.data?.[0]?.asks})},
 {name:"Binance USD-M",type:"perpetual",quote:"USDT",url:"https://fapi.binance.com/fapi/v1/depth?symbol=XRPUSDT&limit=50",parse:d=>({bids:d.bids,asks:d.asks})},
 {name:"Bybit Linear",type:"perpetual",quote:"USDT",url:"https://api.bybit.com/v5/market/orderbook?category=linear&symbol=XRPUSDT&limit=50",parse:d=>({bids:d.result?.b,asks:d.result?.a})},
 {name:"OKX Swap",type:"perpetual",quote:"USDT",url:"https://www.okx.com/api/v5/market/books?instId=XRP-USDT-SWAP&sz=50",parse:d=>({bids:d.data?.[0]?.bids,asks:d.data?.[0]?.asks})},
 {name:"Gate.io Futures",type:"perpetual",quote:"USDT",url:"https://api.gateio.ws/api/v4/futures/usdt/order_book?contract=XRP_USDT&limit=50",parse:d=>({bids:d.bids,asks:d.asks})},
 {name:"KuCoin Futures",type:"perpetual",quote:"USDT",url:"https://api-futures.kucoin.com/api/v1/level2/snapshot?symbol=XRPUSDTM",parse:d=>({bids:d.data?.bids,asks:d.data?.asks})},
 {name:"HTX Linear",type:"perpetual",quote:"USDT",url:"https://api.hbdm.com/linear-swap-ex/market/depth?contract_code=XRP-USDT&type=step0",parse:d=>({bids:d.tick?.bids,asks:d.tick?.asks})}
];
async function json(url:string,cacheSeconds?:number){
 const init:any={signal:AbortSignal.timeout(8000)};
 if(cacheSeconds)init.next={revalidate:cacheSeconds};else init.cache="no-store";
 const response=await fetch(url,init);
 if(!response.ok)throw new Error("HTTP "+response.status);
 return response.json();
}
async function getBook(a:Adapter):Promise<MarketBook>{
 try{
  const raw=await json(a.url,3);const parsed=a.parse(raw);
  const bids=levels(parsed.bids).sort((x,y)=>y.price-x.price);
  const asks=levels(parsed.asks).sort((x,y)=>x.price-y.price);
  if(!bids.length||!asks.length)throw new Error("Empty order book");
  return {exchange:a.name,type:a.type,quote:a.quote,instrument:"XRP/"+a.quote,bids,asks,bestBid:bids[0].price,bestAsk:asks[0].price,status:"online",observedAt:new Date().toISOString()};
 }catch(e:any){return {exchange:a.name,type:a.type,quote:a.quote,instrument:"XRP/"+a.quote,bids:[],asks:[],bestBid:0,bestAsk:0,status:"offline",error:e?.message||"Unavailable"};}
}
export type ArbitrageOpportunity={
 key:string;type:"spot"|"perpetual";buyExchange:string;sellExchange:string;quote:string;instrument:string;
 buyPrice:number;sellPrice:number;grossEdgePct:number;netEdgePct:number;buyFeePct:number;sellFeePct:number;feeAssumption:string;depthMode:"full-visible-spot-book"|"top-of-book-perpetual";
};
// Conservative indicative taker-fee assumptions. Actual fees depend on account tier,
// promotions, fee-token discounts and venue-specific contract schedules; never presented as guaranteed.
const FEE_RATES:Record<string,{spot:number;perpetual:number}>={
 "binance":{spot:0.001,perpetual:0.0005},
 "binance usd-m":{spot:0.001,perpetual:0.0005},
 "okx":{spot:0.0015,perpetual:0.0005},
 "okx swap":{spot:0.0015,perpetual:0.0005},
 "bybit":{spot:0.001,perpetual:0.00055},
 "bybit linear":{spot:0.001,perpetual:0.00055},
 "kraken":{spot:0.0026,perpetual:0.0005},
 "coinbase":{spot:0.004,perpetual:0.0006},
 "gate.io":{spot:0.002,perpetual:0.0005},
 "gate.io futures":{spot:0.002,perpetual:0.0005},
 "kucoin":{spot:0.001,perpetual:0.0006},
 "kucoin futures":{spot:0.001,perpetual:0.0006},
 "mexc":{spot:0.002,perpetual:0.0006},
 "bitget":{spot:0.001,perpetual:0.0006},
 "htx":{spot:0.002,perpetual:0.0006},
 "htx linear":{spot:0.002,perpetual:0.0006},
 "bitstamp":{spot:0.003,perpetual:0.0006},
 "crypto.com":{spot:0.0015,perpetual:0.0005}
};
const DEFAULT_FEE={spot:0.0025,perpetual:0.00075};
const MAX_BOOK_AGE_MS=15_000;
function feeFor(exchange:string,type:"spot"|"perpetual"){
 const row=FEE_RATES[exchange.toLowerCase()];
 return row?.[type]??DEFAULT_FEE[type];
}
function validBook(book:MarketBook,now:number){
 if(book.status!=="online"||!book.observedAt)return false;
 const age=now-Date.parse(book.observedAt);
 if(!Number.isFinite(age)||age< -2_000||age>MAX_BOOK_AGE_MS)return false;
 if(!Number.isFinite(book.bestBid)||!Number.isFinite(book.bestAsk)||book.bestBid<=0||book.bestAsk<=book.bestBid)return false;
 // Reject suspiciously wide local books rather than promoting broken/stale venue data.
 if((book.bestAsk/book.bestBid-1)>0.03)return false;
 return true;
}
function vwapForQuantity(rows:BookLevel[],quantity:number){
 let remaining=quantity,notional=0;
 for(const level of rows){
  const take=Math.min(remaining,level.size);
  notional+=take*level.price;remaining-=take;
  if(remaining<=1e-10)break;
 }
 return remaining>1e-8?null:notional/quantity;
}
function comparablePrices(buy:MarketBook,sell:MarketBook){
 if(buy.type==="perpetual")return {buyPrice:buy.bestAsk,sellPrice:sell.bestBid,depthMode:"top-of-book-perpetual" as const};
 // Spot book sizes are base-asset XRP quantities. Compare both books over the same
 // maximum visible base quantity, using VWAP to account for displayed depth/slippage.
 const buyDepth=buy.asks.reduce((sum,x)=>sum+x.size,0);
 const sellDepth=sell.bids.reduce((sum,x)=>sum+x.size,0);
 const quantity=Math.min(buyDepth,sellDepth);
 if(!Number.isFinite(quantity)||quantity<=0)return null;
 const buyPrice=vwapForQuantity(buy.asks,quantity);
 const sellPrice=vwapForQuantity(sell.bids,quantity);
 if(buyPrice===null||sellPrice===null)return null;
 return {buyPrice,sellPrice,depthMode:"full-visible-spot-book" as const};
}
export function calculateXrpArbitrageOpportunities(books:MarketBook[],now=Date.now()):ArbitrageOpportunity[]{
 const usable=books.filter(x=>validBook(x,now));const output:ArbitrageOpportunity[]=[];
 for(const type of ["spot","perpetual"] as const){
  const group=usable.filter(x=>x.type===type);
  for(const buy of group)for(const sell of group){
   if(buy.exchange===sell.exchange||buy.quote!==sell.quote)continue;
   const buyFee=feeFor(buy.exchange,type),sellFee=feeFor(sell.exchange,type);
   const gross=(sell.bestBid/buy.bestAsk-1)*100;
   const net=((sell.bestBid*(1-sellFee))/(buy.bestAsk*(1+buyFee))-1)*100;
   if(!Number.isFinite(net)||net<=0)continue;
   output.push({key:type+"|"+buy.exchange+"|"+sell.exchange+"|"+buy.quote,type,buyExchange:buy.exchange,sellExchange:sell.exchange,quote:buy.quote,instrument:"XRP/"+buy.quote,buyPrice:prices.buyPrice,sellPrice:prices.sellPrice,grossEdgePct:gross,netEdgePct:net,buyFeePct:buyFee*100,sellFeePct:sellFee*100,depthMode:prices.depthMode,feeAssumption:"Indicative conservative taker-fee estimates; actual account fees may differ"});
  }
 }
 return output.sort((a,b)=>b.netEdgePct-a.netEdgePct).slice(0,100);
}
