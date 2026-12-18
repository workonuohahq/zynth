import {NextResponse} from "next/server";
import webpush from "web-push";
import { constantTimeEqual } from "@/lib/security-utils";
import { isAllowedPushEndpoint } from "@/lib/push-endpoint";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=60;

const categoryFor=(type:string)=>{
  if(["deposit","withdrawal","redemption","vault","money_movement"].includes(type))return "money";
  if(["investment","strategy","profit"].includes(type))return "investments";
  if(["security","login","account"].includes(type))return "security";
  if(["trader","daily_report","discipline"].includes(type))return "trader";
  return "system";
};

const authorized=(req:Request)=>{
  const secret=process.env.ZYNTH_PUSH_WORKER_SECRET?.trim();
  return constantTimeEqual(secret,req.headers.get("x-zynth-push-secret"));
};

function safeNotificationPath(value:unknown){
  const fallback="/dashboard/notifications";
  if(typeof value!=="string"||!value.startsWith("/")||value.startsWith("//"))return fallback;
  try{const parsed=new URL(value,"https://zynth.invalid");if(parsed.origin!=="https://zynth.invalid")return fallback;return parsed.pathname+parsed.search+parsed.hash;}catch{return fallback;}
}
function describePushError(error:any){
  return {
    statusCode:Number(error?.statusCode||0)||null,
    body:typeof error?.body==="string"?error.body.slice(0,500):null,
    message:String(error?.message||error).slice(0,500)
  };
}

async function bridge(body:Record<string,unknown>){
  const supabaseUrl=process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  const workerSecret=process.env.ZYNTH_PUSH_WORKER_SECRET?.trim();
  if(!supabaseUrl||!publishableKey||!workerSecret){
    console.error("[ZYNTH_PUSH_CONFIG_MISSING]",{
      supabaseUrl:Boolean(supabaseUrl),
      publishableKey:Boolean(publishableKey),
      workerSecret:Boolean(workerSecret)
    });
    return {ok:false,status:503,error:"Push data service is not configured."};
  }

  try{
    const response=await fetch(`${supabaseUrl}/functions/v1/zynth-push-bridge`,{
      method:"POST",
      headers:{
        "Content-Type":"application/json",
        "apikey":publishableKey
      },
      body:JSON.stringify({...body,secret:workerSecret}),
      cache:"no-store"
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok)return {ok:false,status:response.status,error:String(data?.error||"Push bridge request failed.")};
    return {ok:true,status:200,data:data?.data};
  }catch(error:any){
    console.error("[ZYNTH_PUSH_BRIDGE_REQUEST_FAILED]",String(error?.message||error).slice(0,500));
    return {ok:false,status:502,error:"Push bridge unavailable."};
  }
}

export async function POST(req:Request){
  if(!authorized(req))return NextResponse.json({error:"Unauthorized"},{status:401});

  const publicKey=process.env.NEXT_PUBLIC_ZYNTH_VAPID_PUBLIC_KEY?.trim();
  const privateKey=process.env.ZYNTH_VAPID_PRIVATE_KEY?.trim();
  const subject=process.env.ZYNTH_VAPID_SUBJECT?.trim()||"mailto:security@zynthhq.vercel.app";
  if(!publicKey||!privateKey)return NextResponse.json({error:"Push service is not configured."},{status:503});

  const body=await req.json().catch(()=>({}));
  const notificationId=String(body.notification_id||"").trim();
  if(!notificationId)return NextResponse.json({error:"notification_id is required."},{status:400});

  try{webpush.setVapidDetails(subject,publicKey,privateKey);}
  catch{return NextResponse.json({error:"VAPID credentials are invalid."},{status:503});}

  const contextResult=await bridge({action:"context",notification_id:notificationId});
  if(!contextResult.ok){
    console.error("[ZYNTH_PUSH_CONTEXT_FAILED]",{notificationId,status:contextResult.status,error:contextResult.error});
    return NextResponse.json({error:"Unable to load push delivery context."},{status:500});
  }

  const context=contextResult.data;
  if(!context?.notification)return NextResponse.json({error:"Notification not found."},{status:404});

  const notice=context.notification;
  const preferences=context.preferences||{};
  const subscriptions=Array.isArray(context.subscriptions)?context.subscriptions:[];
  if(preferences?.push_enabled===false || preferences?.[categoryFor(notice.type)]===false){
    return NextResponse.json({ok:true,status:"skipped",reason:"disabled"});
  }
  if(!subscriptions.length)return NextResponse.json({ok:true,status:"skipped",reason:"no_active_device"});

  const metadata=notice.metadata&&typeof notice.metadata==="object"?notice.metadata:{};
  if(metadata.source==="admin_broadcast" && metadata.broadcast_push===false){
    return NextResponse.json({ok:true,status:"skipped",reason:"broadcast_push_disabled"});
  }

  const url=safeNotificationPath(metadata.action_url);
  const payload=JSON.stringify({
    title:notice.title,
    body:notice.body,
    url,
    tag:"zynth-"+notice.id,
    icon:"/icons/zynth-icon.svg",
    badge:"/icons/zynth-icon.svg"
  });

  let delivered=0,revoked=0,failed=0;
  for(const subscription of subscriptions){
    if(!isAllowedPushEndpoint(subscription.endpoint)||!subscription.p256dh||!subscription.auth){failed++;console.warn("[ZYNTH_PUSH_BLOCKED_ENDPOINT]",{notificationId,subscriptionId:subscription.id});continue;}
    try{
      await webpush.sendNotification(
        {endpoint:subscription.endpoint,keys:{p256dh:subscription.p256dh,auth:subscription.auth}},
        payload,
        {TTL:86400}
      );
      delivered++;
    }catch(error:any){
      const detail=describePushError(error);
      const vapidMismatch=detail.statusCode===403 && /VAPID credentials.*do not correspond/i.test(detail.body||"");
      if(detail.statusCode===404||detail.statusCode===410||vapidMismatch){
        const revokeResult=await bridge({action:"revoke",subscription_id:subscription.id});
        if(!revokeResult.ok){
          console.error("[ZYNTH_PUSH_REVOKE_FAILED]",{notificationId,subscriptionId:subscription.id,status:revokeResult.status});
        }
        revoked++;
        if(vapidMismatch){
          console.warn("[ZYNTH_PUSH_VAPID_ROTATION_STALE_SUBSCRIPTION]",{
            notificationId,
            subscriptionId:subscription.id
          });
        }
        continue;
      }
      failed++;
      console.error("[ZYNTH_PUSH_DELIVERY_FAILED]",{
        notificationId,
        subscriptionId:subscription.id,
        endpointHost:new URL(subscription.endpoint).hostname,
        ...detail
      });
    }
  }

  const status=delivered>0?(failed>0||revoked>0?"partial":"sent"):"failed";

  if(metadata.source==="admin_broadcast"){
    const recordResult=await bridge({
      action:"broadcast_result",
      notification_id:notificationId,
      delivered,
      failed,
      revoked
    });
    if(!recordResult.ok)console.error("[ZYNTH_BROADCAST_PUSH_RECORD_FAILED]",{notificationId,status:recordResult.status});
  }

  console.log("[ZYNTH_PUSH_DELIVERY_SUMMARY]",{notificationId,delivered,failed,revoked,status});
  return NextResponse.json({ok:delivered>0,status,delivered,failed,revoked});
}

