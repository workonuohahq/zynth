import {NextResponse} from "next/server";
import {nowPaymentsBridge} from "@/lib/nowpayments-bridge";
import {decryptProviderSecret} from "@/lib/secure-provider-secrets";
import {normalizeNowStatus,verifyNowPaymentsSignature} from "@/lib/nowpayments";
export const runtime="nodejs";
export async function POST(req:Request){
  try{
    const declaredLength=Number(req.headers.get("content-length")||0);
    if(Number.isFinite(declaredLength)&&declaredLength>65536)return NextResponse.json({error:"Webhook payload is too large."},{status:413});
    const raw=await req.text();
    if(Buffer.byteLength(raw,"utf8")>65536)return NextResponse.json({error:"Webhook payload is too large."},{status:413});
    let payload:any;
    try{payload=JSON.parse(raw);}catch{return NextResponse.json({error:"Invalid webhook JSON."},{status:400});}
    if(!payload||typeof payload!=="object"||Array.isArray(payload))return NextResponse.json({error:"Invalid webhook payload."},{status:400});
    const signature=req.headers.get("x-nowpayments-sig")||"";
    const {data:settings,error:settingsError}=await nowPaymentsBridge("config");
    if(settingsError||!settings?.ipn_secret_ciphertext)return NextResponse.json({error:"Webhook configuration unavailable."},{status:503});
    let secret:string;try{secret=decryptProviderSecret(settings.ipn_secret_ciphertext);}catch{return NextResponse.json({error:"Webhook configuration is invalid."},{status:503});}
    if(!verifyNowPaymentsSignature(payload,signature,secret))return NextResponse.json({error:"Invalid signature."},{status:401});
    const paymentId=String(payload?.payment_id||"");const orderId=String(payload?.order_id||"");
    if(!paymentId||!orderId)return NextResponse.json({error:"Missing payment identifiers."},{status:400});
    const status=normalizeNowStatus(payload.payment_status);const payCurrency=String(payload.pay_currency||"").toLowerCase().trim();
    if(status==="unknown"||!payCurrency)return NextResponse.json({error:"Invalid payment status or currency."},{status:400});
    const actuallyPaid=payload.actually_paid==null?null:Number(payload.actually_paid);
    if(actuallyPaid!==null&&(!Number.isFinite(actuallyPaid)||actuallyPaid<0))return NextResponse.json({error:"Invalid paid amount."},{status:400});
    let providerFee:number|null=null;
    if(payload?.fee)providerFee=Number(payload.fee?.serviceFee||0)+Number(payload.fee?.depositFee||0)+Number(payload.fee?.withdrawalFee||0);
    const {data:result,error,code}=await nowPaymentsBridge("process_ipn",{
      payment_id:paymentId,order_id:orderId,status,pay_currency:payCurrency,actually_paid:actuallyPaid,
      provider_fee:providerFee,transaction_hash:payload?.payin_hash||payload?.transaction_hash||payload?.hash||null,payload
    });
    if(error){
      const known:any={PAYMENT_NOT_RECOGNIZED:404,PAYMENT_ORDER_MISMATCH:409,PAYMENT_CURRENCY_MISMATCH:409,UNAUTHORIZED:401};
      const statusCode=known[code||""]||500;
      return NextResponse.json({error:statusCode===404?"Payment not recognized.":statusCode===409?"Payment/order mismatch.":"Webhook processing failed."},{status:statusCode});
    }
    return NextResponse.json(result||{ok:true});
  }catch(e:any){console.error("NOWPAYMENTS_IPN_ERROR",e);return NextResponse.json({error:"Webhook processing failed."},{status:500});}
}
