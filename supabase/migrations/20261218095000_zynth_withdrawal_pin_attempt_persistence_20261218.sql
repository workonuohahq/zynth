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

  IF p.locked_until IS NOT NULL AND p.locked_until>pg_catalog.now() THEN
    RETURN false;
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

  IF p.failed_attempts+1>=5 THEN
    UPDATE public.zynth_withdrawal_pins
    SET failed_attempts=5,
        locked_until=pg_catalog.now()+interval '15 minutes',
        updated_at=pg_catalog.now()
    WHERE user_id=uid;

    INSERT INTO public.zynth_withdrawal_security_events(user_id,event_type,risk_score)
    VALUES(uid,'pin_locked',80);
  ELSE
    UPDATE public.zynth_withdrawal_pins
    SET failed_attempts=failed_attempts+1,
        updated_at=pg_catalog.now()
    WHERE user_id=uid;

    INSERT INTO public.zynth_withdrawal_security_events(user_id,event_type,risk_score)
    VALUES(uid,'pin_failure',50);
  END IF;

  -- Do not raise here: an exception would roll back the attempt counter and lockout.
  RETURN false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.zynth_change_withdrawal_pin(p_current_pin text,p_new_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  uid uuid:=auth.uid();
  locked timestamptz;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'AUTHENTICATION_REQUIRED'; END IF;

  IF p_new_pin IS NULL OR p_new_pin !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'PIN_MUST_BE_6_DIGITS';
  END IF;

  IF p_new_pin IN ('000000','111111','222222','333333','444444','555555','666666','777777','888888','999999','123456','654321','012345','543210') THEN
    RAISE EXCEPTION 'PIN_TOO_WEAK';
  END IF;

  IF NOT public.zynth_withdrawal_pin_check(p_current_pin) THEN
    SELECT locked_until INTO locked
    FROM public.zynth_withdrawal_pins WHERE user_id=uid;
    RETURN pg_catalog.jsonb_build_object(
      'ok',false,
      'code',CASE WHEN locked IS NOT NULL AND locked>pg_catalog.now() THEN 'PIN_LOCKED' ELSE 'INVALID_PIN' END
    );
  END IF;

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

CREATE OR REPLACE FUNCTION public.request_withdrawal_by_source(
  p_user_id uuid,p_amount numeric,p_beneficiary_id uuid,p_source text,p_pin text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_risk public.zynth_risk_scores%rowtype;
  v_result jsonb;
  v_intent jsonb;
  v_locked timestamptz;
BEGIN
  IF auth.uid() IS NULL OR auth.uid()<>p_user_id THEN
    RAISE EXCEPTION 'AUTHORIZATION_REQUIRED';
  END IF;
  IF NOT public.zynth_kyc_is_complete(p_user_id) THEN
    RAISE EXCEPTION 'KYC_REQUIRED';
  END IF;

  IF NOT public.zynth_withdrawal_pin_check(p_pin) THEN
    SELECT locked_until INTO v_locked
    FROM public.zynth_withdrawal_pins WHERE user_id=p_user_id;
    RETURN jsonb_build_object(
      'ok',false,
      'code',CASE WHEN v_locked IS NOT NULL AND v_locked>now() THEN 'PIN_LOCKED' ELSE 'INVALID_PIN' END
    );
  END IF;

  IF NOT EXISTS(SELECT 1 FROM public.withdrawal_beneficiaries WHERE id=p_beneficiary_id AND user_id=p_user_id) THEN
    RAISE EXCEPTION 'BENEFICIARY_NOT_FOUND';
  END IF;
  IF EXISTS(
    SELECT 1 FROM public.withdrawal_beneficiaries
    WHERE id=p_beneficiary_id AND user_id=p_user_id
      AND security_locked_until IS NOT NULL AND security_locked_until>now()
  ) THEN
    RAISE EXCEPTION 'BENEFICIARY_COOLING_DOWN';
  END IF;

  v_intent:=public.zynth_risk_record_system_event(
    p_user_id,'WITHDRAWAL_INTENT','withdrawal_security','beneficiary',
    p_beneficiary_id::text,NULL,NULL,NULL,
    jsonb_build_object('amount',p_amount,'source',p_source)
  );

  SELECT * INTO v_risk FROM public.zynth_risk_scores WHERE user_id=p_user_id;
  IF coalesce(v_risk.classification,'LOW')='CRITICAL' THEN
    INSERT INTO public.zynth_withdrawal_security_events(user_id,event_type,risk_score,metadata)
    VALUES(p_user_id,'withdrawal_blocked_pin',coalesce(v_risk.score,0),jsonb_build_object('reason','CRITICAL_RISK_RESTRICTION'));
    RAISE EXCEPTION 'WITHDRAWAL_RISK_REVIEW_REQUIRED';
  END IF;

  v_result:=public.request_withdrawal_by_source(p_user_id,p_amount,p_beneficiary_id,p_source);

  IF coalesce(v_risk.classification,'LOW')='HIGH'
     AND coalesce((v_result->>'withdrawal_id'),'')<>'' THEN
    UPDATE public.withdrawal_requests
    SET status='under_review',
        metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object(
          'risk_review_required',true,'risk_score',v_risk.score,'risk_classification',v_risk.classification
        )
    WHERE id=(v_result->>'withdrawal_id')::uuid;
    v_result:=v_result||jsonb_build_object('status','under_review','risk_review_required',true);
  END IF;

  RETURN v_result;
END;
$function$;
