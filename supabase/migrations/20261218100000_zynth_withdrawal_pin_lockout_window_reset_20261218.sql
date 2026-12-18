CREATE OR REPLACE FUNCTION public.zynth_withdrawal_pin_check(p_pin text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  uid uuid := auth.uid();
  p record;
  ok boolean;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED';
  END IF;

  SELECT * INTO p
  FROM public.zynth_withdrawal_pins
  WHERE user_id=uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PIN_NOT_SET';
  END IF;

  IF p.locked_until IS NOT NULL THEN
    IF p.locked_until>pg_catalog.now() THEN
      RETURN false;
    END IF;

    -- A completed cooldown starts a fresh five-attempt window.
    UPDATE public.zynth_withdrawal_pins
    SET failed_attempts=0,
        locked_until=NULL,
        updated_at=pg_catalog.now()
    WHERE user_id=uid;
    p.failed_attempts:=0;
  END IF;

  ok := p_pin IS NOT NULL
    AND pg_catalog.length(p_pin)=6
    AND p_pin ~ '^[0-9]{6}$'
    AND extensions.crypt(p_pin,p.pin_hash)=p.pin_hash;

  IF ok THEN
    UPDATE public.zynth_withdrawal_pins
    SET failed_attempts=0,
        locked_until=NULL,
        last_verified_at=pg_catalog.now(),
        updated_at=pg_catalog.now()
    WHERE user_id=uid;

    INSERT INTO public.zynth_withdrawal_security_events(user_id,event_type)
    VALUES(uid,'pin_success');

    RETURN true;
  END IF;

  IF coalesce(p.failed_attempts,0)+1>=5 THEN
    UPDATE public.zynth_withdrawal_pins
    SET failed_attempts=5,
        locked_until=pg_catalog.now()+interval '15 minutes',
        updated_at=pg_catalog.now()
    WHERE user_id=uid;

    INSERT INTO public.zynth_withdrawal_security_events(user_id,event_type,risk_score)
    VALUES(uid,'pin_locked',80);
  ELSE
    UPDATE public.zynth_withdrawal_pins
    SET failed_attempts=coalesce(p.failed_attempts,0)+1,
        updated_at=pg_catalog.now()
    WHERE user_id=uid;

    INSERT INTO public.zynth_withdrawal_security_events(user_id,event_type,risk_score)
    VALUES(uid,'pin_failure',50);
  END IF;

  -- Return a result instead of raising so the failed-attempt counter commits.
  RETURN false;
END;
$function$;
