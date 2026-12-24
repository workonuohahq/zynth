import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {constantTimeEqual} from "@/lib/security-utils";
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from "@/lib/supabase/config";
import {runXrpArbitrageScan} from "@/lib/trader/arbi-scan";

export const runtime="nodejs";
export const dynamic="force-dynamic";

async function handle(request:Request){
 const authorization=request.headers.get("authorization")||"";
 const bearer=authorization.replace(/^Bearer\\s+/i,"").trim();
 const cronSecret=request.headers.get("x-cron-secret")||bearer;
 const pushSecret=request.headers.get("x-zynth-push-secret")||"";
 const cronAuthorized=Boolean(process.env.CRON_SECRET)&&constantTimeEqual(process.env.CRON_SECRET,cronSecret);
 const workerSecret=process.env.ZYNTH_PUSH_WORKER_SECRET?.trim()||"";
 const pushAuthorized=Boolean(workerSecret)&&constantTimeEqual(workerSecret,pushSecret);
 if(!cronAuthorized&&!pushAuthorized)return NextResponse.json({error:"Unauthorized"},{status:401});
 if(!workerSecret||!SUPABASE_URL||!SUPABASE_PUBLISHABLE_KEY)return NextResponse.json({error:"Scanner notification service is not configured."},{status:503});
 try{
  const scan=await runXrpArbitrageScan();
  const supabase=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data,error}=await supabase.rpc("zynth_process_trader_arbi_alerts",{
   p_secret:workerSecret,
   p_opportunities:scan.opportunities,
   p_scanned_at:scan.scannedAt
  });
  if(error){
   console.error("[ZYNTH_ARBI_ALERT_PROCESSING_FAILED]",{code:error.code||null,message:String(error.message||"").slice(0,300)});
   return NextResponse.json({error:"XRP scan completed but Trader alerts could not be processed."},{status:503});
  }
  const result=data||{};
  console.log("[ZYNTH_ARBI_CRON_SUMMARY]",{
   scannedAt:scan.scannedAt,
   spotMarkets:scan.discovery.spotMarkets,
   onlineBooks:scan.books.filter(x=>x.status==="online").length,
   opportunities:scan.opportunities.length,
   candidates:result.candidates||0,
   notificationsCreated:result.notifications_created||0
  });
  return NextResponse.json({
   ok:true,scanned:true,scannedAt:scan.scannedAt,discovery:scan.discovery,
   onlineBooks:scan.books.filter(x=>x.status==="online").length,
   opportunities:scan.opportunities.length,
   alertProcessing:result,warnings:scan.warnings
  });
 }catch(error:any){
  console.error("[ZYNTH_ARBI_CRON_FAILED]",String(error?.message||error).slice(0,500));
  return NextResponse.json({error:"Scheduled XRP market scan failed."},{status:500});
 }
}

export const GET=handle;
export const POST=handle;
