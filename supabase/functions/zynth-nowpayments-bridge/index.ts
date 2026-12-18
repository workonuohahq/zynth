import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405);

  const runtimeSecret = req.headers.get("x-zynth-runtime-secret")?.trim() || "";
  if (!runtimeSecret) return json({ ok: false, error: "Unauthorized.", code: "UNAUTHORIZED" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRoleKey) return json({ ok: false, error: "Payment bridge is not configured." }, 503);

  const supabase = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { "x-zynth-runtime-secret": runtimeSecret } },
  });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const { data: config, error: configError } = await supabase.rpc("get_nowpayments_runtime_config");
  if (configError || !config) {
    const unauthorized = configError?.message === "UNAUTHORIZED";
    return json({
      ok: false,
      error: unauthorized ? "Unauthorized." : "Payment configuration unavailable.",
      code: unauthorized ? "UNAUTHORIZED" : "CONFIG_UNAVAILABLE",
    }, unauthorized ? 401 : 503);
  }

  const action = String(body.action || "");
  if (action === "config") return json({ ok: true, data: config });

  if (action === "reconciliation_candidates") {
    const limit = Math.max(1, Math.min(50, Math.floor(Number(body.limit) || 25)));
    const { data, error } = await supabase.rpc("get_nowpayments_reconciliation_candidates", { p_limit: limit });
    if (error) return json({ ok: false, error: "Unable to load reconciliation candidates.", code: error.message }, 500);
    return json({ ok: true, data: data || [] });
  }

  if (action === "record_payment") {
    const userId = String(body.user_id || "");
    const depositId = String(body.deposit_id || "");
    const payCurrency = String(body.pay_currency || "");
    const ngnAmount = Number(body.ngn_amount);
    const usdAmount = Number(body.usd_amount);
    const usdNgnRate = Number(body.usd_ngn_rate);
    const fxSource = String(body.fx_source || "");
    const payment = body.payment;

    if (!userId || !depositId || !payCurrency.trim() ||
        !Number.isFinite(ngnAmount) || !Number.isFinite(usdAmount) ||
        !Number.isFinite(usdNgnRate) || !payment || typeof payment !== "object" || Array.isArray(payment)) {
      return json({ ok: false, error: "Invalid payment record.", code: "INVALID_PAYMENT_RECORD" }, 400);
    }

    const { data, error } = await supabase.rpc("record_nowpayments_payment_server", {
      p_user_id: userId,
      p_deposit_id: depositId,
      p_pay_currency: payCurrency,
      p_ngn_amount: ngnAmount,
      p_usd_amount: usdAmount,
      p_usd_ngn_rate: usdNgnRate,
      p_fx_source: fxSource,
      p_payment: payment,
    });
    if (error) {
      const code = String(error.message || "PAYMENT_RECORD_FAILED");
      const statusCode = code === "UNAUTHORIZED" ? 401
        : code === "DEPOSIT_NOT_FOUND" ? 404
        : code === "DEPOSIT_NOT_PENDING" || code === "PAYMENT_ORDER_MISMATCH" ||
          code === "PAYMENT_CURRENCY_MISMATCH" || code === "DEPOSIT_AMOUNT_MISMATCH" ? 409
        : code.startsWith("INVALID_") || code.includes("CURRENCY") || code.includes("MISMATCH") ? 400 : 500;
      return json({ ok: false, error: "Unable to record payment.", code }, statusCode);
    }
    return json({ ok: true, data });
  }

  if (action === "process_ipn") {
    const paymentId = String(body.payment_id || "");
    const orderId = String(body.order_id || "");
    const status = String(body.status || "");
    const payCurrency = String(body.pay_currency || "");
    const actuallyPaid = body.actually_paid == null ? null : Number(body.actually_paid);
    const providerFee = body.provider_fee == null ? null : Number(body.provider_fee);
    const transactionHash = body.transaction_hash == null ? null : String(body.transaction_hash);
    const payload = body.payload;

    if (!paymentId.trim() || !orderId.trim() || !status || !payCurrency.trim() ||
        !payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ ok: false, error: "Invalid payment event.", code: "INVALID_PAYMENT_EVENT" }, 400);
    }
    if (!["waiting","confirming","confirmed","finished","failed","expired","refunded","partially_paid","sending"].includes(status)) {
      return json({ ok: false, error: "Invalid payment status.", code: "INVALID_PAYMENT_STATUS" }, 400);
    }
    if ((actuallyPaid !== null && (!Number.isFinite(actuallyPaid) || actuallyPaid < 0)) ||
        (providerFee !== null && (!Number.isFinite(providerFee) || providerFee < 0))) {
      return json({ ok: false, error: "Invalid payment amounts.", code: "INVALID_PAYMENT_AMOUNTS" }, 400);
    }

    const { data, error } = await supabase.rpc("process_nowpayments_ipn", {
      p_payment_id: paymentId,
      p_order_id: orderId,
      p_status: status,
      p_pay_currency: payCurrency,
      p_actually_paid: actuallyPaid,
      p_provider_fee: providerFee,
      p_transaction_hash: transactionHash,
      p_payload: payload,
    });
    if (error) {
      const code = String(error.message || "PROCESSING_FAILED");
      const statusCode = code === "PAYMENT_NOT_RECOGNIZED" ? 404
        : code === "PAYMENT_ORDER_MISMATCH" || code === "PAYMENT_CURRENCY_MISMATCH" ? 409
        : code === "UNAUTHORIZED" ? 401
        : code === "INVALID_PAYMENT_STATUS" || code === "INVALID_PAYMENT_AMOUNTS" || code === "PAYMENT_CURRENCY_REQUIRED" ? 400 : 500;
      return json({ ok: false, error: "Webhook processing failed.", code }, statusCode);
    }
    return json({ ok: true, data: data || { ok: true } });
  }

  return json({ ok: false, error: "Unknown payment bridge action." }, 400);
});
