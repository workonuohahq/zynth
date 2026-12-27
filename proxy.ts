import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase/config";
import { PWA_TOKEN_HEADER, validatePwaCredential } from "@/lib/pwa/server";
import { createSupabaseBearerClient, getBearerToken } from "@/lib/supabase/request";

const PUBLIC_API_PREFIXES=["/api/health","/api/cron","/api/pwa","/api/webhooks","/api/payments/nowpayments/ipn","/api/payments/nowpayments/reconcile","/api/human-check","/api/register","/api/christmas","/api/analytics"];
const PUSH_API_PREFIXES=["/api/push"];
const AUTH_ATTRIBUTION_API_PREFIXES=["/api/zpa/claim"];
const ACCOUNT_STATUS_EXEMPT_PREFIXES=["/api/health","/api/cron","/api/webhooks","/api/payments/nowpayments/ipn","/api/payments/nowpayments/reconcile","/api/human-check","/api/register","/api/security/session"];

function isAuthAttributionApi(path:string,method:string){return startsWithAny(path,AUTH_ATTRIBUTION_API_PREFIXES)||(path==="/api/referral"&&method==="POST");}
function isPath(path:string,prefix:string){return path===prefix||path.startsWith(`${prefix}/`);}
function startsWithAny(path:string,prefixes:string[]){return prefixes.some(p=>isPath(path,p));}
function isDashboardPage(path:string){return isPath(path,"/dashboard");}
function isAdminPage(path:string){return isPath(path,"/admin");}
function isTraderPage(path:string){return isPath(path,"/trader");}
function isPublicApi(path:string){return startsWithAny(path,PUBLIC_API_PREFIXES);}
function isPushApi(path:string){return startsWithAny(path,PUSH_API_PREFIXES);}
function isProtectedApi(path:string,method:string){return path.startsWith("/api/")&&!isPublicApi(path)&&!isPushApi(path)&&!isAuthAttributionApi(path,method)&&!isPath(path,"/api/admin");}
function isAccountGatedApi(path:string){return path.startsWith("/api/")&&!startsWithAny(path,ACCOUNT_STATUS_EXEMPT_PREFIXES);}
function getJwtSessionId(token:string|null|undefined):string|null{
  if(!token)return null;
  try{const part=token.split(".")[1];if(!part)return null;const payload=JSON.parse(Buffer.from(part,"base64url").toString("utf8"));return typeof payload.session_id==="string"?payload.session_id:null;}catch{return null;}
}
function getRoleKeys(rows:unknown){if(!Array.isArray(rows))return new Set<string>();return new Set(rows.map((r:any)=>typeof r==="string"?r:r?.role_key).filter((r):r is string=>typeof r==="string"));}
function denied(code:string,message:string){
  const result=NextResponse.json({error:message,code,message},{status:403});
  result.headers.set("Cache-Control","private, no-store, max-age=0, must-revalidate");
  result.headers.set("X-Content-Type-Options","nosniff");
  return result;
}

export async function proxy(request:NextRequest){
  let response=NextResponse.next({request});
  const path=request.nextUrl.pathname;
  if(path==="/api/push/send")return response;
  const zpaPathSegments=path.split("/");
  const zpaPathCode=zpaPathSegments[1]==="join"&&zpaPathSegments[2]==="zpa"?zpaPathSegments[3]||"":"";
  const zpaQueryCode=path==="/login"?request.nextUrl.searchParams.get("zpa")||"":"";
  const incomingZpaCode=(zpaPathCode||zpaQueryCode).trim().toUpperCase();
  if(/^ZPA-[A-Z0-9]{10}$/.test(incomingZpaCode)&&!request.cookies.get("zynth_zpa_referral")?.value){
    response.cookies.set("zynth_zpa_referral",incomingZpaCode,{
      httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:60*60*24*30
    });
  }
  response.headers.set("Cache-Control","private, no-store, max-age=0, must-revalidate");
  response.headers.set("Pragma","no-cache");
  response.headers.set("X-Content-Type-Options","nosniff");
  response.headers.set("Referrer-Policy","strict-origin-when-cross-origin");
  if(!SUPABASE_URL||!SUPABASE_PUBLISHABLE_KEY)return NextResponse.json({error:"Authentication service is unavailable."},{status:503});

  // A valid Supabase access token is the only native authentication signal.
  // Do not trust User-Agent, query parameters or a client-supplied native flag.
  const bearerToken=getBearerToken(request.headers);
  const supabase=bearerToken
    ? createSupabaseBearerClient(bearerToken)
    : createServerClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{cookies:{
        getAll:()=>request.cookies.getAll(),
        setAll(values){values.forEach(({name,value,options})=>{request.cookies.set(name,value);response.cookies.set(name,value,options);});}
      }});
  const {data:{user}}=await supabase.auth.getUser();
  const protectedPage=isDashboardPage(path)||isAdminPage(path)||isTraderPage(path);
  const protectedApi=isProtectedApi(path,request.method);
  if(!user){
    if(protectedApi||isPushApi(path))return denied("AUTH_REQUIRED","Authentication required.");
    if(protectedPage)return NextResponse.redirect(new URL("/login",request.url));
    return response;
  }

  // Enforce the database's single-active-device decision at the edge for every
  // protected page and API request. This prevents a replaced device from
  // continuing to use an otherwise-valid Supabase access token.
  const isSessionRegistration=path==="/api/security/session"&&request.method==="POST"&&
    (await request.clone().json().catch(()=>null))?.action==="register";
  if(protectedPage||(protectedApi&&!isSessionRegistration)){
    const {data:{session}}=await supabase.auth.getSession();
    const sessionToken=bearerToken||session?.access_token||null;
    const authSessionId=getJwtSessionId(sessionToken);
    const pwaToken=request.headers.get(PWA_TOKEN_HEADER);
    if(!authSessionId||(protectedApi&&!pwaToken)){
      if(protectedPage)return NextResponse.redirect(new URL("/login?reason=session_replaced",request.url));
      return NextResponse.json({error:"This device session is no longer active.",code:"SESSION_REPLACED"},{status:409,headers:{"Cache-Control":"private, no-store"}});
    }
    const {data:sessionActive,error:sessionCheckError}=await supabase.rpc("zynth_security_validate_auth_session",{
      p_auth_session_id:authSessionId,p_session_key:pwaToken||null
    });
    if(sessionCheckError){
      if(protectedPage)return NextResponse.redirect(new URL("/pwa-boot?reason=validation_unavailable&next="+encodeURIComponent(path+request.nextUrl.search),request.url));
      return NextResponse.json({error:"Security validation is temporarily unavailable.",code:"SECURITY_VALIDATION_UNAVAILABLE"},{status:503,headers:{"Cache-Control":"private, no-store"}});
    }
    if(sessionActive!==true){
      if(protectedPage)return NextResponse.redirect(new URL("/login?reason=session_replaced",request.url));
      return NextResponse.json({error:"This device session has been replaced by a newer login.",code:"SESSION_REPLACED"},{status:409,headers:{"Cache-Control":"private, no-store"}});
    }
  }

  if(protectedPage||isAccountGatedApi(path)){
    const {data:account,error:accountError}=await supabase.from("users").select("account_status").eq("id",user.id).maybeSingle();
    if(accountError||!account)return NextResponse.json({error:"Account status could not be verified."},{status:503});
    if(account.account_status==="suspended"||account.account_status==="deactivated"){
      if(path.startsWith("/api/"))return denied("ACCOUNT_DISABLED","Account access is unavailable.");
      return NextResponse.redirect(new URL("/account-disabled",request.url));
    }
    if(account.account_status!=="active"&&account.account_status!=="restricted")return NextResponse.json({error:"Account status is not valid for access."},{status:503});
  }

  if(path==="/login"&&request.nextUrl.searchParams.get("reason")!=="session_replaced")return NextResponse.redirect(new URL("/dashboard",request.url));
  let roles=new Set<string>();
  let rolesVerified=true;
  if(protectedPage||protectedApi){const {data,error:roleLookupError}=await supabase.rpc("zynth_get_my_roles",{p_user_id:user.id});rolesVerified=!roleLookupError;roles=getRoleKeys(data);}
  const isAdmin=roles.has("admin"),isTrader=roles.has("trader"),isInvestor=roles.has("investor");
  if(isAdminPage(path)){if(!isAdmin)return NextResponse.redirect(new URL("/dashboard",request.url));return response;}
  if(isTraderPage(path)){if(!isTrader)return NextResponse.redirect(new URL("/dashboard",request.url));return response;}
  if(isDashboardPage(path)){
    // Trader is an additional workspace role, not a replacement for the
    // standard dashboard. Keep dashboard access for Trader-only accounts.
    if(!isInvestor&&isAdmin)return NextResponse.redirect(new URL("/admin",request.url));
    return response;
  }
  if(protectedApi){
    // Native clients must present the same per-install device credential as
    // installed PWAs. Bearer authentication alone never unlocks protected APIs.
    const valid=await validatePwaCredential(supabase,user.id,request.headers.get(PWA_TOKEN_HEADER));
    if(!valid)return denied("PWA_REQUIRED","Install and open ZYNTH as an app to access protected workspace features.");
    if (request.headers.get("x-zynth-app-platform") === "android" && rolesVerified && !isAdmin) {
      const { data: controls, error: controlsError } = await supabase
        .from("zynth_app_release_controls")
        .select("force_update_enabled,minimum_supported_version_code")
        .eq("platform", "android").maybeSingle();
      if (controlsError) console.error("[ANDROID_VERSION_ENFORCEMENT_UNAVAILABLE]", controlsError);
      const installedBuild = Number.parseInt(request.headers.get("x-zynth-android-build") || "0", 10) || 0;
      if (!controlsError && controls?.force_update_enabled && installedBuild < Number(controls.minimum_supported_version_code || 0)) {
        return NextResponse.json({
          error: "A newer ZYNTH Android version is required.",
          code: "APP_UPDATE_REQUIRED",
          minimumSupportedVersionCode: Number(controls.minimum_supported_version_code || 0)
        }, { status: 426, headers: { "Cache-Control": "no-store" } });
      }
    }
    return response;
  }
  if(isPushApi(path))return response;
  return response;
}
export const config={matcher:["/dashboard/:path*","/admin/:path*","/trader/:path*","/api/:path*","/login","/join/zpa/:path*"]};
