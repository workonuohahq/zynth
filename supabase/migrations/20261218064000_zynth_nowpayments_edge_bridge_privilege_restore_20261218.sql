CREATE OR REPLACE FUNCTION public.get_nowpayments_runtime_config()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  s record;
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

  SELECT enabled, price_currency, fixed_rate, fee_paid_by_user,
         api_key_ciphertext, ipn_secret_ciphertext, last_test_status,
         usd_ngn_rate, fx_source, fx_updated_at
    INTO s
  FROM public.zynth_payment_provider_settings
  WHERE provider='nowpayments'
  LIMIT 1;

  IF NOT FOUND THEN RAISE EXCEPTION 'NOWPAYMENTS_NOT_CONFIGURED'; END IF;

  RETURN jsonb_build_object(
    'enabled',coalesce(s.enabled,false),
    'price_currency','usd',
    'fixed_rate',coalesce(s.fixed_rate,false),
    'fee_paid_by_user',coalesce(s.fee_paid_by_user,false),
    'api_key_ciphertext',s.api_key_ciphertext,
    'ipn_secret_ciphertext',s.ipn_secret_ciphertext,
    'last_test_status',s.last_test_status,
    'usd_ngn_rate',s.usd_ngn_rate,
    'fx_source',s.fx_source,
    'fx_updated_at',s.fx_updated_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_nowpayments_runtime_config() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_nowpayments_runtime_config() TO service_role;

REVOKE ALL ON FUNCTION public.process_nowpayments_ipn(text,text,text,text,numeric,numeric,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_nowpayments_ipn(text,text,text,text,numeric,numeric,text,jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.get_nowpayments_reconciliation_candidates(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_nowpayments_reconciliation_candidates(integer) TO service_role;
