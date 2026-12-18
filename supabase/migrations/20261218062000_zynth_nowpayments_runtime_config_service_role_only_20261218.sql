CREATE OR REPLACE FUNCTION public.get_nowpayments_runtime_config()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE s record;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED';
  END IF;

  SELECT enabled, price_currency, fixed_rate, fee_paid_by_user,
         api_key_ciphertext, last_test_status, usd_ngn_rate, fx_source, fx_updated_at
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
    'last_test_status',s.last_test_status,
    'usd_ngn_rate',s.usd_ngn_rate,
    'fx_source',s.fx_source,
    'fx_updated_at',s.fx_updated_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_nowpayments_runtime_config() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_nowpayments_runtime_config() TO service_role;
