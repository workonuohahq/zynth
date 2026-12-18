CREATE OR REPLACE FUNCTION public.get_nowpayments_reconciliation_candidates(p_limit integer DEFAULT 25)
RETURNS TABLE(id uuid, deposit_id uuid, nowpayments_payment_id text, order_id text, payment_status text, pay_currency text, updated_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  headers_raw text := current_setting('request.headers', true);
  provided text;
BEGIN
  provided := CASE WHEN headers_raw IS NULL OR headers_raw='' THEN NULL
                   ELSE headers_raw::json->>'x-zynth-runtime-secret' END;

  IF provided IS NULL OR NOT EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name='zynth_nowpayments_reconcile_secret'
      AND decrypted_secret=provided
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  RETURN QUERY
  SELECT cp.id, cp.deposit_id, cp.nowpayments_payment_id, cp.order_id,
         cp.payment_status, cp.pay_currency, cp.updated_at
  FROM public.zynth_crypto_payments cp
  JOIN public.deposit_requests d ON d.id=cp.deposit_id
  WHERE cp.nowpayments_payment_id IS NOT NULL
    AND d.status='pending'
    AND cp.payment_status NOT IN ('finished','failed','expired','refunded')
  ORDER BY cp.updated_at ASC
  LIMIT greatest(1,least(coalesce(p_limit,25),100));
END;
$function$;

CREATE OR REPLACE FUNCTION public.process_nowpayments_ipn(
  p_payment_id text,
  p_order_id text,
  p_status text,
  p_pay_currency text,
  p_actually_paid numeric,
  p_provider_fee numeric,
  p_transaction_hash text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  headers_raw text := current_setting('request.headers', true);
  provided text;
  record_row public.zynth_crypto_payments;
  result jsonb;
  pay_amount numeric;
BEGIN
  provided := CASE WHEN headers_raw IS NULL OR headers_raw='' THEN NULL
                   ELSE headers_raw::json->>'x-zynth-runtime-secret' END;

  IF provided IS NULL OR NOT EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name='zynth_nowpayments_reconcile_secret'
      AND decrypted_secret=provided
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF nullif(trim(p_payment_id),'') IS NULL OR nullif(trim(p_order_id),'') IS NULL THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_IDENTIFIERS';
  END IF;

  IF p_status NOT IN ('waiting','confirming','confirmed','finished','failed','expired','refunded','partially_paid','sending') THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_STATUS';
  END IF;

  IF nullif(trim(p_pay_currency),'') IS NULL THEN
    RAISE EXCEPTION 'PAYMENT_CURRENCY_REQUIRED';
  END IF;

  IF (p_actually_paid IS NOT NULL AND p_actually_paid < 0)
     OR (p_provider_fee IS NOT NULL AND p_provider_fee < 0) THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_AMOUNTS';
  END IF;

  SELECT * INTO record_row
  FROM public.zynth_crypto_payments
  WHERE nowpayments_payment_id=p_payment_id
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_NOT_RECOGNIZED'; END IF;
  IF record_row.order_id<>p_order_id THEN RAISE EXCEPTION 'PAYMENT_ORDER_MISMATCH'; END IF;
  IF lower(p_pay_currency)<>lower(record_row.pay_currency) THEN
    RAISE EXCEPTION 'PAYMENT_CURRENCY_MISMATCH';
  END IF;

  pay_amount:=record_row.pay_amount;

  IF p_status='finished' AND pay_amount IS NOT NULL
     AND (p_actually_paid IS NULL OR p_actually_paid+1e-10<pay_amount) THEN
    UPDATE public.zynth_crypto_payments
    SET payment_status='partially_paid',
        failure_reason='Final callback reported less than the required crypto amount.',
        last_ipn_at=now(),
        last_ipn_payload=p_payload,
        provider_payload=p_payload,
        updated_at=now()
    WHERE id=record_row.id;
    RETURN jsonb_build_object('ok',true,'status','partially_paid');
  END IF;

  SELECT to_jsonb(x) INTO result
  FROM public.zynth_finalize_crypto_payment(
    p_payment_id,
    p_status,
    p_actually_paid,
    p_pay_currency,
    p_transaction_hash,
    p_provider_fee,
    p_payload
  ) x;

  RETURN jsonb_build_object('ok',true,'result',result);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_nowpayments_reconciliation_candidates(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_nowpayments_reconciliation_candidates(integer) TO service_role;

REVOKE ALL ON FUNCTION public.process_nowpayments_ipn(text,text,text,text,numeric,numeric,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_nowpayments_ipn(text,text,text,text,numeric,numeric,text,jsonb) TO service_role;
