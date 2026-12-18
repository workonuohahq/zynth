CREATE OR REPLACE FUNCTION public.zynth_change_withdrawal_pin(p_current_pin text, p_new_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'AUTHENTICATION_REQUIRED'; END IF;
  IF p_new_pin IS NULL OR p_new_pin !~ '^[0-9]{6}$' THEN RAISE EXCEPTION 'PIN_MUST_BE_6_DIGITS'; END IF;
  IF p_new_pin IN ('000000','111111','222222','333333','444444','555555','666666','777777','888888','999999','123456','654321','012345','543210') THEN
    RAISE EXCEPTION 'PIN_TOO_WEAK';
  END IF;

  -- Reuse the withdrawal verifier so failed attempts increment and lock the PIN after five failures.
  PERFORM public.zynth_withdrawal_pin_check(p_current_pin);

  UPDATE public.zynth_withdrawal_pins
  SET pin_hash=extensions.crypt(p_new_pin,extensions.gen_salt('bf',10)),
      failed_attempts=0,
      locked_until=NULL,
      last_changed_at=pg_catalog.now(),
      updated_at=pg_catalog.now()
  WHERE user_id=uid;

  IF NOT FOUND THEN RAISE EXCEPTION 'PIN_NOT_SET'; END IF;

  INSERT INTO public.zynth_withdrawal_security_events(user_id,event_type)
  VALUES(uid,'pin_changed');

  RETURN pg_catalog.jsonb_build_object('ok',true,'configured',true);
END;
$function$;
