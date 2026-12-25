import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const amount = Number(body?.amount);
    const method = String(body?.method || "manual");
    const strategyId = body?.strategyId ? String(body.strategyId) : null;
    if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "Enter a valid amount." }, { status: 400 });
    const client = await createSupabaseServerClient();
    const { data: { user } } = await client.auth.getUser();
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const { data, error } = await client.rpc("create_deposit_request", { p_user_id:user.id, p_amount:amount, p_method:method, p_strategy_id:strategyId });
    if (error) {
      const status = /BELOW_MINIMUM|BELOW_MINIMUM_INVESTMENT|ABOVE_MAXIMUM_INVESTMENT|STRATEGY_UNAVAILABLE|INVALID_AMOUNT|INVALID_METHOD|DEPOSITS_DISABLED|AUTHORIZATION|PENDING_DEPOSIT_EXISTS|PENDING_WITHDRAWAL_EXISTS|ACCOUNT_RESTRICTED|ACTIVE_POSITION_EXISTS|STRATEGY_EXIT_PENDING/.test(error.message) ? 400 : 503;
      const errorText =
        error.message === "DEPOSITS_DISABLED" ? "Deposits are temporarily paused." :
        error.message === "ACCOUNT_RESTRICTED" ? "This account is restricted from creating new funding requests. Contact support if you believe this is an error." :
        error.message === "PENDING_DEPOSIT_EXISTS" ? "You already have a pending deposit. Check Activity to view its status or cancel it before starting another." :
        error.message === "PENDING_WITHDRAWAL_EXISTS" ? "You have a pending withdrawal. Complete or cancel it before starting a new deposit." :
        error.message === "ACTIVE_POSITION_EXISTS" ? "You already have an active position in this strategy. Top up the existing position, or fully liquidate it before opening another." :
        error.message === "STRATEGY_EXIT_PENDING" ? "Your full redemption is still awaiting administrator release. You can open a new position after the exit is completed." :
        error.message === "BELOW_MINIMUM_INVESTMENT" ? "That amount is below this strategy's minimum investment." :
        error.message === "ABOVE_MAXIMUM_INVESTMENT" ? "That amount is above this strategy's maximum investment." :
        error.message === "STRATEGY_UNAVAILABLE" ? "That strategy is no longer available for investment." :
        error.message;
      return NextResponse.json({ error:errorText || "Unable to start the payment request.", code:error.message }, { status });
    }
    return NextResponse.json({ ok:true, request:data });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error:"Unable to start the payment request." }, { status:500 });
  }
}