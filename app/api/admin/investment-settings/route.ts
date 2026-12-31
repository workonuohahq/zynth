import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin/auth";

async function adminContext() {
  return getAdminContext();
}

export async function GET() {
  const { supabase: s, user } = await adminContext();
  if (!user) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  const { data, error: rpcError } = await s.rpc("zynth_admin_get_settings", { p_admin_id: user.id });
  if (rpcError) return NextResponse.json({ error: rpcError.message }, { status: 400 });
  return NextResponse.json({ settings: data });
}

export async function PATCH(req: Request) {
  const { supabase: s, user } = await adminContext();
  if (!user) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  // General Settings must never write gateway/funding configuration. Preserve the authoritative values owned by /admin/payments.
  const { data: currentSettings, error: settingsReadError } = await s.rpc("zynth_admin_get_settings", { p_admin_id: user.id });
  if (settingsReadError) return NextResponse.json({ error: settingsReadError.message }, { status: 400 });
  const current = currentSettings || {};
  const keep = (key: string, fallback: any = "") => current[key] ?? fallback;
  const { data, error: rpcError } = await s.rpc("zynth_admin_set_investment_settings", {
    p_admin_id: user.id,
    p_investment_enabled: Boolean(b.investment_enabled),
    p_strategy_entry_enabled: Boolean(b.strategy_entry_enabled),
    p_strategy_exit_enabled: Boolean(b.strategy_exit_enabled),
    p_vault_profit_lock_days: 0,
    p_min_deposit: Number(keep("global_min_deposit", b.global_min_deposit)),
    p_min_withdrawal: Number(b.global_min_withdrawal),
    p_deposit_fee_pct: Number(b.deposit_fee_pct),
    p_deposit_fee_fixed: Number(b.deposit_fee_fixed),
    p_withdrawal_fee_pct: Number(b.withdrawal_fee_pct),
    p_withdrawal_fee_fixed: Number(b.withdrawal_fee_fixed),
    p_deposits_enabled: Boolean(keep("deposits_enabled", b.deposits_enabled)),
    p_withdrawals_enabled: Boolean(b.withdrawals_enabled),
    p_exit_fee_pct: Number(b.exit_fee_pct),
    p_settlement_enabled: Boolean(b.settlement_enabled),
    p_settlement_timezone: String(b.settlement_timezone || "Africa/Lagos"),
    p_settlement_cutoff_time: String(b.settlement_cutoff_time || "23:59:00"),
    p_legacy_settlement_check: false,
    p_require_flat_trading_day: Boolean(b.require_flat_trading_day),
    p_deposit_page_title: String(keep("deposit_page_title", "Fund your wallet")),
    p_deposit_page_subtitle: String(keep("deposit_page_subtitle")),
    p_deposit_page_notice: String(keep("deposit_page_notice")),
    p_deposit_instructions: String(keep("deposit_instructions")),
    p_flutterwave_enabled: Boolean(keep("flutterwave_enabled", false)),
    p_flutterwave_title: String(keep("flutterwave_title", "Flutterwave")),
    p_flutterwave_account_name: String(keep("flutterwave_account_name")),
    p_flutterwave_account_number: String(keep("flutterwave_account_number")),
    p_flutterwave_bank_name: String(keep("flutterwave_bank_name")),
    p_flutterwave_extra: String(keep("flutterwave_extra")),
    p_paystack_enabled: Boolean(keep("paystack_enabled", false)),
    p_paystack_title: String(keep("paystack_title", "Paystack")),
    p_paystack_account_name: String(keep("paystack_account_name")),
    p_paystack_account_number: String(keep("paystack_account_number")),
    p_paystack_bank_name: String(keep("paystack_bank_name")),
    p_paystack_extra: String(keep("paystack_extra")),
    p_withdrawal_processing_notice: String(keep("withdrawal_processing_notice")),
  });
  if (rpcError) return NextResponse.json({ error: rpcError.message }, { status: 400 });
  return NextResponse.json({ settings: data });
}
