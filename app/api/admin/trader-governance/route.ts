import {NextResponse} from "next/server";import {getAdminContext} from "@/lib/admin/auth";
const json=(x:any,s=200)=>NextResponse.json(x,{status:s});
export async function GET(){const {supabase,user}=await getAdminContext();if(!user)return json({error:"Admin access required"},403);
const [{data:rule},{data:actions}]=await Promise.all([
 supabase.from("zynth_trader_rule_documents").select("*").order("version",{ascending:false}),
 supabase.from("zynth_trader_disciplinary_actions").select("*").order("created_at",{ascending:false})
]);
const {data:traders}=await supabase.from("zynth_trader_profiles").select("user_id,status,display_name").order("display_name");
const {data:users}=await supabase.from("users").select("id,email,full_name,account_status");
const {data:strategies}=await supabase.from("zynth_strategies").select("id,trader_id,created_at,status").in("status",["active","paused","pending_review"]);
const {data:monthReports}=await supabase.from("zynth_daily_reports").select("trader_id,strategy_id,report_cycle_date,report_date,status").gte("report_cycle_date",new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth(),1)).toISOString().slice(0,10));
const now=new Date();const y=now.getUTCFullYear(),m=now.getUTCMonth(),monthStart=new Date(Date.UTC(y,m,1)),today=new Date(Date.UTC(y,m,now.getUTCDate()));
const weekdays=(from:Date,to:Date)=>{let n=0,d=new Date(from);for(;d<=to;d.setUTCDate(d.getUTCDate()+1)){const day=d.getUTCDay();if(day!==0&&day!==6)n++;}return n};
const merged=(traders||[]).map((t:any)=>{const u=(users||[]).find((x:any)=>x.id===t.user_id);const a=(actions||[]).filter((x:any)=>x.trader_id===t.user_id&&x.action_type==="warning"&&x.status==="active");const ts=(strategies||[]).filter((x:any)=>x.trader_id===t.user_id);let required=0;for(const st of ts){const start=new Date(Math.max(new Date(st.created_at).getTime(),monthStart.getTime()));required+=weekdays(start,today)}const submitted=new Set((monthReports||[]).filter((r:any)=>r.trader_id===t.user_id&&r.status!=="rejected").map((r:any)=>r.strategy_id+"|"+(r.report_cycle_date||r.report_date))).size;const expected=Math.max(0,required);const missed=Math.max(0,expected-submitted);return {...t,email:u?.email,full_name:u?.full_name,account_status:u?.account_status,warning_count:a.length,missed_reports:missed}});
const {data:ack}=await supabase.from("zynth_trader_rule_acknowledgements").select("trader_id,document_id,acknowledged_at");
return json({rules:rule||[],actions:actions||[],traders:merged,acknowledgements:ack||[]})}
export async function POST(req:Request){
  const {supabase,user}=await getAdminContext();
  if(!user)return json({error:"Admin access required"},403);
  const body=await req.json().catch(()=>null);
  if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid request"},400);

  if(body.action==="publish_rule"||body.action==="save_draft"){
    const content=typeof body.content==="string"?body.content.trim():"";
    const title=typeof body.title==="string"?body.title.trim():"ZYNTH Trader Rules & Standards";
    if(!content||content.length>100000||title.length>200)return json({error:"Invalid rule content or title"},400);
    const {data,error}=await supabase.rpc("zynth_admin_save_trader_rule",{
      p_admin_id:user.id,p_title:title,p_content:content,
      p_requires_reacknowledgement:body.requiresReacknowledgement!==false,
      p_publish:body.action==="publish_rule"
    });
    if(error){
      const message=String(error.message||"");
      const status=message==="ADMIN_REQUIRED"?403:message.startsWith("INVALID_")?400:500;
      return json({error:status===500?"Unable to save trader rules.":message},status);
    }
    return json({rule:data});
  }

  if(body.action==="disciplinary"){
    const traderId=typeof body.traderId==="string"?body.traderId:"";
    const type=typeof body.type==="string"?body.type:"warning";
    const severity=typeof body.severity==="string"?body.severity:"medium";
    const reason=typeof body.reason==="string"?body.reason.trim():"Disciplinary action";
    const details=typeof body.details==="string"?body.details:"";
    if(!traderId||!["warning","suspension","termination","reinstatement","note"].includes(type))return json({error:"Invalid disciplinary action"},400);
    if(reason.length<1||reason.length>500||details.length>5000)return json({error:"Invalid disciplinary details"},400);
    const {data,error}=await supabase.rpc("zynth_admin_trader_discipline",{
      p_admin_id:user.id,p_trader_id:traderId,p_action_type:type,p_severity:severity,p_reason:reason,p_details:details
    });
    if(error){
      const message=String(error.message||"");
      const status=message==="ADMIN_REQUIRED"?403:message==="TRADER_PROFILE_NOT_FOUND"?404:message.startsWith("INVALID_")?400:500;
      return json({error:status===500?"Unable to record disciplinary action.":message},status);
    }
    return json(data);
  }
  return json({error:"Unknown action"},400);
}
