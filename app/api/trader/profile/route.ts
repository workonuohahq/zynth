import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";

const stringLimits:Record<string,number>={
  display_name:120,bio:3000,country:100,trading_style:100,holding_period:100,
  risk_management:3000,broker_platform:100
};
const numericLimits:Record<string,{min:number;max:number;integer?:boolean}>={
  years_experience:{min:0,max:80,integer:true},
  typical_risk_pct:{min:0,max:100},
  historical_drawdown_pct:{min:0,max:100}
};

export async function PATCH(req:Request){
  const s=await createSupabaseServerClient();
  const {data:{user}}=await s.auth.getUser();
  if(!user)return NextResponse.json({error:"Authentication required."},{status:401});

  const {data:account}=await s.from("users").select("account_status").eq("id",user.id).maybeSingle();
  const {data:hasTrader,error:roleError}=await s.rpc("zynth_has_role",{p_user_id:user.id,p_role_key:"trader"});
  if(account?.account_status!=="active"||roleError||!hasTrader)return NextResponse.json({error:"Trader access required."},{status:403});

  const body=await req.json().catch(()=>null);
  if(!body||typeof body!=="object"||Array.isArray(body))return NextResponse.json({error:"Invalid profile data."},{status:400});
  const patch:Record<string,unknown>={};

  for(const [key,max] of Object.entries(stringLimits)){
    if(!Object.prototype.hasOwnProperty.call(body,key))continue;
    if(typeof body[key]!=="string")return NextResponse.json({error:"Invalid "+key+" value."},{status:400});
    const value=body[key].trim();
    if(value.length>max)return NextResponse.json({error:key+" is too long."},{status:400});
    patch[key]=value;
  }

  for(const [key,limit] of Object.entries(numericLimits)){
    if(!Object.prototype.hasOwnProperty.call(body,key))continue;
    const value=Number(body[key]);
    if(!Number.isFinite(value)||value<limit.min||value>limit.max||(limit.integer&&!Number.isInteger(value))){
      return NextResponse.json({error:"Invalid "+key+" value."},{status:400});
    }
    patch[key]=value;
  }

  if(Object.prototype.hasOwnProperty.call(body,"markets")){
    if(!Array.isArray(body.markets)||body.markets.length>20||body.markets.some((v:unknown)=>typeof v!=="string"||v.trim().length>50)){
      return NextResponse.json({error:"Invalid markets list."},{status:400});
    }
    patch.markets=Array.from(new Set(body.markets.map((v:string)=>v.trim()).filter(Boolean)));
  }

  if(Object.prototype.hasOwnProperty.call(body,"track_record_url")){
    const value=body.track_record_url;
    if(value===null||value==="")patch.track_record_url=null;
    else if(typeof value!=="string"||value.length>2048)return NextResponse.json({error:"Invalid track record URL."},{status:400});
    else {
      try{const url=new URL(value);if(url.protocol!=="https:"||url.username||url.password)return NextResponse.json({error:"Track record links must use HTTPS."},{status:400});patch.track_record_url=url.toString();}
      catch{return NextResponse.json({error:"Invalid track record URL."},{status:400});}
    }
  }

  if(!Object.keys(patch).length)return NextResponse.json({error:"No editable profile fields were provided."},{status:400});
  const {data,error}=await s.from("zynth_trader_profiles").update(patch).eq("user_id",user.id).select("*").single();
  if(error)return NextResponse.json({error:"Unable to update trader profile."},{status:400});
  return NextResponse.json({profile:data},{headers:{"Cache-Control":"private, no-store"}});
}
