CREATE OR REPLACE FUNCTION public.record_nowpayments_payment_server(
  p_user_id uuid,
  p_deposit_id uuid,
  p_pay_currency text,
  p_ngn_amount numeric,
  p_usd_amount numeric,
  p_usd_ngn_rate numeric,
  p_fx_source text,
  p_payment jsonb
)
RETURNS public.zynth_crypto_payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  d record;
  r public.zynth_crypto_payments;
  headers_raw text := current_setting('request.headers', true);
  provided text;
  provider_status text;
  provider_currency text;
  provider_pay_amount numeric;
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

  IF p_user_id IS NULL OR p_deposit_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_OWNER';
  END IF;
  IF nullif(trim(p_pay_currency),'') IS NULL THEN
    RAISE EXCEPTION 'PAYMENT_CURRENCY_REQUIRED';
  END IF;
  IF p_ngn_amount IS NULL OR p_ngn_amount<=0 THEN
    RAISE EXCEPTION 'INVALID_NGN_AMOUNT';
  END IF;
  IF p_usd_amount IS NULL OR p_usd_amount<=0 THEN
    RAISE EXCEPTION 'INVALID_USD_AMOUNT';
  END IF;
  IF p_usd_ngn_rate IS NULL OR p_usd_ngn_rate<=0 THEN
    RAISE EXCEPTION 'INVALID_FX_RATE';
  END IF;
  IF p_payment IS NULL OR jsonb_typeof(p_payment)<>'object' THEN
    RAISE EXCEPTION 'INVALID_PROVIDER_PAYMENT';
  END IF;
  IF nullif(trim(p_payment->>'payment_id'),'') IS NULL
     OR nullif(trim(p_payment->>'pay_address'),'') IS NULL
     OR nullif(trim(p_payment->>'pay_amount'),'') IS NULL THEN
    RAISE EXCEPTION 'INCOMPLETE_PROVIDER_PAYMENT';
  END IF;

  provider_pay_amount := (p_payment->>'pay_amount')::numeric;
  IF provider_pay_amount<=0 THEN RAISE EXCEPTION 'INVALID_PROVIDER_PAY_AMOUNT'; END IF;

  provider_status := lower(coalesce(nullif(trim(p_payment->>'payment_status'),''),'waiting'));
  IF provider_status NOT IN ('waiting','confirming','confirmed','finished','failed','expired','refunded','partially_paid','sending') THEN
    RAISE EXCEPTION 'INVALID_PROVIDER_PAYMENT_STATUS';
  END IF;

  provider_currency := lower(coalesce(nullif(trim(p_payment->>'pay_currency'),''),trim(p_pay_currency)));
  IF provider_currency<>lower(trim(p_pay_currency)) THEN
    RAISE EXCEPTION 'PAYMENT_CURRENCY_MISMATCH';
  END IF;

  SELECT id,user_id,status,total_amount
  INTO d
  FROM public.deposit_requests
  WHERE id=p_deposit_id AND user_id=p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'DEPOSIT_NOT_FOUND'; END IF;
  IF d.status<>'pending' THEN RAISE EXCEPTION 'DEPOSIT_NOT_PENDING'; END IF;
  IF round(d.total_amount,2)<>round(p_ngn_amount,2) THEN
    RAISE EXCEPTION 'DEPOSIT_AMOUNT_MISMATCH';
  END IF;
  IF abs(round((p_ngn_amount/p_usd_ngn_rate)::numeric,8)-round(p_usd_amount,8))>0.00000001 THEN
    RAISE EXCEPTION 'USD_CONVERSION_MISMATCH';
  END IF;
  IF nullif(trim(p_payment->>'order_id'),'') IS NOT NULL
     AND trim(p_payment->>'order_id')<>p_deposit_id::text THEN
    RAISE EXCEPTION 'PAYMENT_ORDER_MISMATCH';
  END IF;
  IF nullif(trim(p_payment->>'price_currency'),'') IS NOT NULL
     AND lower(trim(p_payment->>'price_currency'))<>'usd' THEN
    RAISE EXCEPTION 'PAYMENT_PRICE_CURRENCY_MISMATCH';
  END IF;

  INSERT INTO public.zynth_crypto_payments(
    user_id,deposit_id,nowpayments_payment_id,order_id,price_amount,price_currency,
    ngn_amount,usd_amount,usd_ngn_rate,fx_source,fx_rate_at,
    pay_amount,pay_currency,pay_address,payment_status,expiration_at,provider_payload
  ) VALUES (
    p_user_id,d.id,nullif(trim(p_payment->>'payment_id'),''),d.id::text,
    p_usd_amount,'usd',p_ngn_amount,p_usd_amount,p_usd_ngn_rate,
    nullif(left(trim(coalesce(p_fx_source,'')),120),''),now(),
    provider_pay_amount,provider_currency,
    nullif(trim(p_payment->>'pay_address'),''),provider_status,
    nullif(p_payment->>'expiration_estimate_date','')::timestamptz,p_payment
  )
  RETURNING * INTO r;

  RETURN r;
END;
$function$;

REVOKE ALL ON FUNCTION public.record_nowpayments_payment_v2(uuid,text,numeric,numeric,numeric,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_nowpayments_payment_v2(uuid,text,numeric,numeric,numeric,text,jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.record_nowpayments_payment_server(uuid,uuid,text,numeric,numeric,numeric,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_nowpayments_payment_server(uuid,uuid,text,numeric,numeric,numeric,text,jsonb) TO service_role;
