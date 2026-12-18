import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const shapes = [
  { id: "circle", label: "Circle", glyph: "●" },
  { id: "triangle", label: "Triangle", glyph: "▲" },
  { id: "square", label: "Square", glyph: "■" },
  { id: "diamond", label: "Diamond", glyph: "◆" },
  { id: "star", label: "Star", glyph: "★" },
  { id: "hexagon", label: "Hexagon", glyph: "⬡" },
];
function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
async function fingerprint(req: Request) {
  const clientId = req.headers.get("x-zynth-client-id")?.trim() || "";
  const ip = req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const identity = /^[a-f0-9-]{36}$/i.test(clientId) ? "client:" + clientId : ip;
  const agent = req.headers.get("user-agent") || "unknown";
  const bytes = new TextEncoder().encode(identity + "|" + agent);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}
const clean = (v: unknown, max = 160) => String(v ?? "").trim().slice(0, max);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) throw new Error("Supabase managed server runtime is not configured.");
    const bridgeSecret = req.headers.get("x-zynth-registration-secret")?.trim() || "";
    if (!bridgeSecret) return json({ error: "Unauthorized." }, 401);
    const db = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { "x-zynth-registration-secret": bridgeSecret } },
    });
    const { data: bridgeValid, error: bridgeError } = await db.rpc("zynth_validate_registration_bridge");
    if (bridgeError || bridgeValid !== true) return json({ error: "Unauthorized." }, 401);
    const body = await req.json().catch(() => ({}));
    const action = clean(body.action, 20);
    const fp = await fingerprint(req);
    const pruneBefore = new Date(Date.now() - 48 * 60 * 60_000).toISOString();
    await db.from("zynth_human_check_challenges").delete().lt("expires_at", pruneBefore);
    await db.from("zynth_human_check_events").delete().lt("created_at", pruneBefore);
    const { data: setting, error: settingError } = await db.from("zynth_registration_security").select("human_check_enabled").eq("id", true).maybeSingle();
    if (settingError) throw settingError;
    const enabled = setting?.human_check_enabled !== false;

    if (action === "challenge") {
      if (!enabled) return json({ enabled: false });
      const since = new Date(Date.now() - 10 * 60_000).toISOString();
      const { count, error } = await db.from("zynth_human_check_events").select("id", { count: "exact", head: true }).eq("fingerprint", fp).eq("event_type", "challenge").gte("created_at", since);
      if (error) throw error;
      if ((count || 0) >= 20) return json({ error: "Too many challenge requests. Please try again in a few minutes." }, 429);
      const kind = clean(body.mode) === "text" ? 3 : crypto.getRandomValues(new Uint8Array(1))[0] % 3;
      const all = shuffled(shapes);
      let answer = all[0];
      let sequence: typeof shapes = [];
      let prompt = "";
      let type: "pattern" | "match" | "order" | "text" = "pattern";
      if (kind === 0) {
        type = "pattern";
        const offset = crypto.getRandomValues(new Uint8Array(1))[0] % all.length;
        const step = crypto.getRandomValues(new Uint8Array(1))[0] % 2 === 0 ? 1 : all.length - 1;
        sequence = [0,1,2,3].map(n => all[(offset + n * step) % all.length]);
        answer = all[(offset + 4 * step) % all.length];
        prompt = "Choose the next symbol in the sequence";
      } else if (kind === 1) {
        type = "match";
        answer = all[crypto.getRandomValues(new Uint8Array(1))[0] % 3];
        sequence = [answer];
        prompt = "Find the exact symbol shown in the reference";
      } else if (kind === 2) {
        type = "order";
        sequence = shuffled(shapes).slice(0, 3);
        answer = sequence[1];
        prompt = "Which symbol is in the middle of the shown order?";
      } else {
        type = "text";
        const a = 2 + (crypto.getRandomValues(new Uint8Array(1))[0] % 7);
        const b = 1 + (crypto.getRandomValues(new Uint8Array(1))[0] % 8);
        answer = { id: String(a+b), label: String(a+b), glyph: String(a+b) };
        sequence = [{ id: "math", label: "Quick maths", glyph: `${a} + ${b} = ?` }];
      }
      const options = type === "text"
        ? shuffled([answer, ...[Number(answer.id)-2, Number(answer.id)-1, Number(answer.id)+1].map(n => ({id:String(n),label:String(n),glyph:String(n)}))])
        : shuffled([answer, ...all.filter(s => s.id !== answer.id).slice(0,3)]);
      const id = crypto.randomUUID();
      const { error: insertError } = await db.from("zynth_human_check_challenges").insert({
        id, answer: answer.id, challenge_type: type,
        expires_at: new Date(Date.now()+120_000).toISOString(), request_fingerprint: fp,
      });
      if (insertError) throw insertError;
      const { error: eventError } = await db.from("zynth_human_check_events").insert({event_type:"challenge",fingerprint:fp});
      if (eventError) throw eventError;
      return json({enabled:true,id,type,prompt,sequence:sequence.map(({id,label,glyph})=>({id,label,glyph})),options:options.map(({id,label,glyph})=>({id,label,glyph})),expiresIn:120});
    }

    if (action === "verify") {
      if (!enabled) return json({ ok: true, skipped: true });
      const challengeId = clean(body.challengeId, 64);
      const answer = clean(body.answer, 40).toLowerCase();
      if (!challengeId || !answer) {
        return json({ ok: false, error: "Complete ZYNTH Human Check before signing in.", code: "HUMAN_CHECK_REQUIRED" }, 400);
      }
      const since = new Date(Date.now() - 60 * 60_000).toISOString();
      const { count, error: failedError } = await db.from("zynth_human_check_events")
        .select("id", { count: "exact", head: true })
        .eq("fingerprint", fp).eq("event_type", "failed").gte("created_at", since);
      if (failedError) throw failedError;
      if ((count || 0) >= 20) return json({ ok: false, error: "Too many failed verification attempts. Please try again later." }, 429);
      const { data: result, error: verifyError } = await db.rpc("zynth_human_check_consume", {
        p_challenge_id: challengeId, p_answer: answer, p_fingerprint: fp,
      });
      if (verifyError) throw verifyError;
      if (result?.ok !== true) {
        await db.from("zynth_human_check_events").insert({ event_type: "failed", fingerprint: fp });
        const reason = result?.reason;
        const error = reason === "expired" ? "That challenge expired. Get a new challenge and try again."
          : reason === "used" ? "That challenge has already been used. Get a new one."
          : "That answer was not accepted. Check the symbols and try again.";
        return json({ ok: false, error, code: "HUMAN_CHECK_FAILED" }, 400);
      }
      return json({ ok: true });
    }

    if (action === "register") {
      const email = clean(body.email, 254).toLowerCase();
      const password = String(body.password ?? "");
      const fullName = clean(body.fullName, 120);
      const referralCode = clean(body.referralCode, 80);
      const zpaCode = clean(body.zpaCode, 80);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 128 || !fullName) {
        return json({error:"Enter a valid email, your full name, and a password between 8 and 128 characters."},400);
      }
      const since = new Date(Date.now()-60*60_000).toISOString();
      const {count,error:countError} = await db.from("zynth_human_check_events").select("id",{count:"exact",head:true}).eq("fingerprint",fp).eq("event_type","registration").gte("created_at",since);
      if(countError) throw countError;
      if((count||0)>=8) return json({error:"Too many registration attempts. Please try again later."},429);
      const {count:failedCount,error:failedError} = await db.from("zynth_human_check_events").select("id",{count:"exact",head:true}).eq("fingerprint",fp).eq("event_type","failed").gte("created_at",since);
      if(failedError) throw failedError;
      if((failedCount||0)>=20) return json({error:"Too many failed verification attempts. Please try again later."},429);
      if(enabled) {
        const challengeId = clean(body.challengeId,64);
        const answer = clean(body.answer,40).toLowerCase();
        if(!challengeId || !answer) return json({error:"Complete ZYNTH Human Check before creating your account.",code:"HUMAN_CHECK_REQUIRED"},400);
        const {data:result,error:verifyError} = await db.rpc("zynth_human_check_consume",{p_challenge_id:challengeId,p_answer:answer,p_fingerprint:fp});
        if(verifyError) throw verifyError;
        if(result?.ok!==true) {
          await db.from("zynth_human_check_events").insert({event_type:"failed",fingerprint:fp});
          return json({error:result?.reason==="expired"?"That challenge expired. Get a new challenge and try again.":result?.reason==="used"?"That challenge has already been used. Get a new one.":"That answer was not accepted. Check the symbols and try again.",code:"HUMAN_CHECK_FAILED"},400);
        }
      }
      const {error:eventError} = await db.from("zynth_human_check_events").insert({event_type:"registration",fingerprint:fp});
      if(eventError) throw eventError;
      const metadata: Record<string,string> = {full_name:fullName};
      if(referralCode) metadata.zynth_referral_code=referralCode;
      if(zpaCode) metadata.zynth_zpa_code=zpaCode;
      const {data,error} = await db.auth.admin.createUser({email,password,email_confirm:true,user_metadata:metadata});
      if(error) {
        const duplicate=/already|registered|exists/i.test(error.message);
        return json({error:duplicate?"An account with this email may already exist. Try signing in or resetting your password.":"We could not create your account. Please check your details and try again."},duplicate?409:400);
      }
      if(!data.user) return json({error:"Account creation could not be confirmed. Please try signing in."},500);
      return json({ok:true,email:data.user.email});
    }
    return json({error:"Unknown registration action."},400);
  } catch (error) {
    console.error("ZYNTH registration service failed",error);
    return json({error:"Registration is temporarily unavailable. Please try again shortly."},503);
  }
});