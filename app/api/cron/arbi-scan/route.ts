import {NextResponse} from "next/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {constantTimeEqual} from "@/lib/security-utils";
import {runXrpArbitrageScan} from "@/lib/trader/arbi-scan";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;

const ALERT_NET_EDGE_PCT=0.15;
const MAX_ALERTS_PER_SCAN=25;
const fmt=(value:number)=>Number(value).toLocaleString("en-US",{maximumFractionDigits:8});

export async function GET(request:Request){
 const authorization=request.headers.get("authorization")||"";
 const bearer=authorization.replace(/^Bearer\\s+/i,"").trim();
 const cronSecret=request.headers.get("x-cron-secret")||bearer;
 const pushSecret=request.headers.get("x-zynth-push-secret")||"";
 const cronAuthorized=Boolean(process.env.CRON_SECRET)&&constantTimeEqual(process.env.CRON_SECRET,cronSecret);
 const pushAuthorized=Boolean(process.env.ZYNTH_PUSH_WORKER_SECRET)&&constantTimeEqual(process.env.ZYNTH_PUSH_WORKER_SECRET,pushSecret);
 if(!cronAuthorized&&!pushAuthorized)return NextResponse.json({error:"Unauthorized"},{status:401});
 try{
  const admin=createSupabaseAdminClient();
  const {data:assignments,error:assignmentError}=await admin.from("zynth_user_roles").select("user_id,role_id,expires_at").eq("is_active",true);
  if(assignmentError)throw assignmentError;
  const roleIds=[...new Set((assignments||[]).map(x=>x.role_id))];
  if(!roleIds.length)return NextResponse.json({ok:true,scanned:false,reason:"no_active_trader_roles",notified:0});
  const {data:roles,error:rolesError}=await admin.from("zynth_roles").select("id,key,is_active").in("id",roleIds).eq("key","trader").eq("is_active",true);
  if(rolesError)throw rolesError;
  const traderRoleIds=new Set((roles||[]).map(x=>x.id));
  const traderIds=[...new Set((assignments||[]).filter(x=>traderRoleIds.has(x.role_id)&&(!x.expires_at||new Date(x.expires_at).getTime()>Date.now())).map(x=>x.user_id))];
  if(!traderIds.length)return NextResponse.json({ok:true,scanned:false,reason:"no_active_traders",notified:0});
  const {data:users,error:userError}=await admin.from("users").select("id").in("id",traderIds).eq("account_status","active");
  if(userError)throw userError;
  const recipients=(users||[]).map(x=>x.id);
  if(!recipients.length)return NextResponse.json({ok:true,scanned:false,reason:"no_active_trader_accounts",notified:0});

  const scan=await runXrpArbitrageScan();
  const candidates=scan.opportunities.filter(x=>x.netEdgePct>=ALERT_NET_EDGE_PCT).slice(0,MAX_ALERTS_PER_SCAN);
  let opportunitiesClaimed=0,notificationsCreated=0,notificationFailures=0;
  for(const opportunity of candidates){
   const {data:claimed,error:claimError}=await admin.rpc("zynth_claim_trader_arbi_alert",{p_opportunity_key:opportunity.key,p_net_edge_pct:opportunity.netEdgePct});
   if(claimError){console.error("[ZYNTH_ARBI_ALERT_CLAIM_FAILED]",{key:opportunity.key,code:claimError.code||null});continue;}
   if(!claimed)continue;
   opportunitiesClaimed++;
   const typeLabel=opportunity.type==="spot"?"Spot":"Perpetual";
   const title="XRP "+typeLabel+" arbitrage detected";
   const body="Buy "+opportunity.instrument+" on "+opportunity.buyExchange+" at "+fmt(opportunity.buyPrice)+" "+opportunity.quote+"; sell on "+opportunity.sellExchange+" at "+fmt(opportunity.sellPrice)+" "+opportunity.quote+". Estimated net spread: "+opportunity.netEdgePct.toFixed(3)+"% after assumed 0.10% fees per leg.";
   const actionUrl="/trader?opportunity="+encodeURIComponent(opportunity.key);
   const rows=recipients.map(user_id=>({user_id,title,body,type:"trader",metadata:{event:"xrp_arbitrage_opportunity",source:"zynth_arbi_scanner",opportunity_key:opportunity.key,market_type:opportunity.type,instrument:opportunity.instrument,buy_exchange:opportunity.buyExchange,sell_exchange:opportunity.sellExchange,buy_price:opportunity.buyPrice,sell_price:opportunity.sellPrice,quote:opportunity.quote,gross_edge_pct:opportunity.grossEdgePct,net_edge_pct:opportunity.netEdgePct,fee_assumption:opportunity.feeAssumption,scanned_at:scan.scannedAt,action_url:actionUrl}}));
   const {data:created,error:insertError}=await admin.from("notifications").insert(rows).select("id");
   if(insertError){notificationFailures+=recipients.length;console.error("[ZYNTH_ARBI_NOTIFICATION_INSERT_FAILED]",{key:opportunity.key,code:insertError.code||null});}
   else notificationsCreated+=created?.length||0;
  }
  console.log("[ZYNTH_ARBI_CRON_SUMMARY]",{scannedAt:scan.scannedAt,spotMarkets:scan.discovery.spotMarkets,onlineBooks:scan.books.filter(x=>x.status==="online").length,candidates:candidates.length,opportunitiesClaimed,notificationsCreated,notificationFailures});
  return NextResponse.json({ok:true,scanned:true,scannedAt:scan.scannedAt,discovery:scan.discovery,onlineBooks:scan.books.filter(x=>x.status==="online").length,candidates:candidates.length,opportunitiesClaimed,notificationsCreated,notificationFailures,warnings:scan.warnings});
 }catch(error:any){
  console.error("[ZYNTH_ARBI_CRON_FAILED]",String(error?.message||error).slice(0,500));
  return NextResponse.json({error:"Scheduled XRP market scan failed."},{status:500});
 }
}
