-- Establish a currency-independent per-unit NAV basis and remove the legacy seed balance.
-- All monetary/account-equity fields remain denominated in the strategy currency.
-- Existing investor value is preserved by scaling NAV down and units up by the same factor.

LOCK TABLE public.zynth_strategies, public.zynth_investments,
  public.zynth_investment_events, public.zynth_nav_history,
  public.zynth_settlements, public.zynth_redemption_requests,
  public.transactions IN ACCESS EXCLUSIVE MODE;

CREATE TEMP TABLE zynth_nav_rebase_20261224 AS
SELECT id, starting_nav AS old_starting_nav, nav AS old_nav,
       high_water_mark AS old_high_water_mark, total_units AS old_total_units
FROM public.zynth_strategies
WHERE starting_nav >= 10;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.zynth_redemption_requests
    WHERE strategy_id IN (SELECT id FROM zynth_nav_rebase_20261224)
      AND status IN ('pending','approved','processing')
  ) THEN
    RAISE EXCEPTION 'NAV_REBASE_BLOCKED_OPEN_REDEMPTIONS';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.zynth_daily_reports
    WHERE strategy_id IN (SELECT id FROM zynth_nav_rebase_20261224)
      AND status = 'pending'
  ) THEN
    RAISE EXCEPTION 'NAV_REBASE_BLOCKED_PENDING_REPORTS';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.zynth_strategies s
    WHERE s.id IN (SELECT id FROM zynth_nav_rebase_20261224)
      AND coalesce(s.current_reported_balance,0) <= 0
      AND NOT EXISTS (
        SELECT 1 FROM public.zynth_daily_reports r
        WHERE r.strategy_id=s.id AND r.status='confirmed'
      )
      AND s.starting_balance > 0
  ) THEN
    RAISE EXCEPTION 'LEGACY_OPENING_EQUITY_REQUIRES_RECONCILIATION';
  END IF;
END $$;

DO $$
DECLARE
  v_before numeric;
  v_after numeric;
BEGIN
  SELECT coalesce(sum(i.current_value),0)
  INTO v_before
  FROM public.zynth_investments i
  WHERE i.strategy_id IN (SELECT id FROM zynth_nav_rebase_20261224)
    AND i.status='active';

  UPDATE public.zynth_strategies s
  SET starting_nav=s.starting_nav/1000,
      nav=s.nav/1000,
      high_water_mark=s.high_water_mark/1000,
      total_units=s.total_units*1000,
      updated_at=now()
  WHERE s.id IN (SELECT id FROM zynth_nav_rebase_20261224);

  UPDATE public.zynth_investments i
  SET units=i.units*1000,
      entry_nav=i.entry_nav/1000,
      updated_at=now()
  WHERE i.strategy_id IN (SELECT id FROM zynth_nav_rebase_20261224);

  UPDATE public.zynth_investment_events e
  SET units=e.units*1000,
      nav=e.nav/1000,
      metadata=
        CASE WHEN e.metadata ? 'previous_nav' AND e.metadata->>'previous_nav' IS NOT NULL
          THEN jsonb_set(e.metadata,'{previous_nav}',to_jsonb((e.metadata->>'previous_nav')::numeric/1000),false)
          ELSE e.metadata END
  WHERE e.strategy_id IN (SELECT id FROM zynth_nav_rebase_20261224);

  UPDATE public.zynth_investment_events e
  SET metadata=
        CASE WHEN e.metadata ? 'new_nav' AND e.metadata->>'new_nav' IS NOT NULL
          THEN jsonb_set(e.metadata,'{new_nav}',to_jsonb((e.metadata->>'new_nav')::numeric/1000),false)
          ELSE e.metadata END
  WHERE e.strategy_id IN (SELECT id FROM zynth_nav_rebase_20261224)
    AND e.metadata ? 'new_nav' AND e.metadata->>'new_nav' IS NOT NULL;
  UPDATE public.zynth_investment_events e
  SET metadata=
    (CASE WHEN e.metadata ? 'nav' AND e.metadata->>'nav' IS NOT NULL
      THEN jsonb_set(e.metadata,'{nav}',to_jsonb((e.metadata->>'nav')::numeric/1000),false)
      ELSE e.metadata END)
  WHERE e.strategy_id IN (SELECT id FROM zynth_nav_rebase_20261224)
    AND e.metadata ? 'nav' AND e.metadata->>'nav' IS NOT NULL;

  UPDATE public.zynth_investment_events e
  SET metadata=
    (CASE WHEN e.metadata ? 'units' AND e.metadata->>'units' IS NOT NULL
      THEN jsonb_set(e.metadata,'{units}',to_jsonb((e.metadata->>'units')::numeric*1000),false)
      ELSE e.metadata END)
  WHERE e.strategy_id IN (SELECT id FROM zynth_nav_rebase_20261224)
    AND e.metadata ? 'units' AND e.metadata->>'units' IS NOT NULL;

  UPDATE public.zynth_nav_history h
  SET previous_nav=h.previous_nav/1000,
      nav=h.nav/1000
  WHERE h.strategy_id IN (SELECT id FROM zynth_nav_rebase_20261224);

  UPDATE public.zynth_settlements st
  SET previous_nav=st.previous_nav/1000,
      nav=st.nav/1000
  WHERE st.strategy_id IN (SELECT id FROM zynth_nav_rebase_20261224);

  UPDATE public.zynth_redemption_requests rr
  SET requested_units=rr.requested_units*1000,
      nav=rr.nav/1000,
      metadata=
        CASE WHEN rr.metadata ? 'nav' AND rr.metadata->>'nav' IS NOT NULL
          THEN jsonb_set(rr.metadata,'{nav}',to_jsonb((rr.metadata->>'nav')::numeric/1000),false)
          ELSE rr.metadata END
  WHERE rr.strategy_id IN (SELECT id FROM zynth_nav_rebase_20261224);

  UPDATE public.zynth_redemption_requests rr
  SET metadata=
        CASE WHEN rr.metadata ? 'units' AND rr.metadata->>'units' IS NOT NULL
          THEN jsonb_set(rr.metadata,'{units}',to_jsonb((rr.metadata->>'units')::numeric*1000),false)
          ELSE rr.metadata END
  WHERE rr.strategy_id IN (SELECT id FROM zynth_nav_rebase_20261224)
    AND rr.metadata ? 'units' AND rr.metadata->>'units' IS NOT NULL;

  UPDATE public.transactions t
  SET metadata=
    (CASE WHEN t.metadata ? 'nav' AND t.metadata->>'nav' IS NOT NULL
      THEN jsonb_set(t.metadata,'{nav}',to_jsonb((t.metadata->>'nav')::numeric/1000),false)
      ELSE t.metadata END)
  WHERE t.metadata->>'strategy_id' IN (
    SELECT id::text FROM zynth_nav_rebase_20261224
  ) AND t.metadata ? 'nav' AND t.metadata->>'nav' IS NOT NULL;

  UPDATE public.transactions t
  SET metadata=
    (CASE WHEN t.metadata ? 'units' AND t.metadata->>'units' IS NOT NULL
      THEN jsonb_set(t.metadata,'{units}',to_jsonb((t.metadata->>'units')::numeric*1000),false)
      ELSE t.metadata END)
  WHERE t.metadata->>'strategy_id' IN (
    SELECT id::text FROM zynth_nav_rebase_20261224
  ) AND t.metadata ? 'units' AND t.metadata->>'units' IS NOT NULL;

  SELECT coalesce(sum(i.units*s.nav),0)
  INTO v_after
  FROM public.zynth_investments i
  JOIN public.zynth_strategies s ON s.id=i.strategy_id
  WHERE i.strategy_id IN (SELECT id FROM zynth_nav_rebase_20261224)
    AND i.status='active';

  IF abs(v_after-v_before) > 0.000001 THEN
    RAISE EXCEPTION 'NAV_REBASE_VALUE_MISMATCH: before %, after %',v_before,v_after;
  END IF;
END $$;

-- NAV and units are rebased; account equity and all monetary ledgers remain unchanged.
INSERT INTO public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
SELECT NULL,'strategy.nav_unit_basis_migrated','zynth_strategy',s.id,
  jsonb_build_object(
    'previous_starting_nav',r.old_starting_nav,
    'starting_nav',s.starting_nav,
    'previous_nav',r.old_nav,
    'nav',s.nav,
    'unit_scale_factor',1000,
    'investor_value_preserved',true
  )
FROM public.zynth_strategies s
JOIN zynth_nav_rebase_20261224 r ON r.id=s.id;

DROP TABLE zynth_nav_rebase_20261224;

-- Admin strategy list no longer exposes the retired starting-balance field.
CREATE OR REPLACE FUNCTION public.zynth_admin_list_strategies(p_admin_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path='public','pg_temp'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR auth.uid()<>p_admin_id
     OR NOT public.zynth_has_role(auth.uid(),'admin')
     OR NOT EXISTS(SELECT 1 FROM public.users WHERE id=auth.uid() AND account_status='active')
  THEN RAISE EXCEPTION 'ADMIN_AUTHORIZATION_REQUIRED'; END IF;

  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id',s.id,'name',s.name,'description',s.description,'status',s.status,
      'risk_frozen',s.risk_frozen,'risk_freeze_reason',s.risk_freeze_reason,
      'maximum_drawdown_pct',s.maximum_drawdown_pct,'daily_loss_limit_pct',s.daily_loss_limit_pct,
      'maximum_aum',s.maximum_aum,'maximum_investor_allocation',s.maximum_investor_allocation,
      'maximum_strategy_allocation_pct',s.maximum_strategy_allocation_pct,
      'minimum_liquidity_reserve',s.minimum_liquidity_reserve,
      'emergency_freeze_threshold_pct',s.emergency_freeze_threshold_pct,
      'nav',s.nav,'current_reported_balance',s.current_reported_balance,
      'starting_balance',0,
      'minimum_investment',s.minimum_investment,'maximum_investment',s.maximum_investment,
      'maximum_capacity',s.maximum_capacity,'redemption_window_days',s.redemption_window_days,
      'processing_time_min_business_days',s.processing_time_min_business_days,
      'processing_time_max_business_days',s.processing_time_max_business_days,
      'lock_period_days',s.lock_period_days,'total_units',s.total_units,
      'current_aum',coalesce((
        SELECT sum(i.units*s.nav) FROM public.zynth_investments i
        WHERE i.strategy_id=s.id AND i.status='active'
      ),0),
      'trader_id',s.trader_id,
      'trader_name',coalesce(tp.display_name,u.full_name,u.email,'Unassigned'),
      'trader_email',u.email,'created_at',s.created_at,'updated_at',s.updated_at
    ) ORDER BY s.created_at DESC)
    FROM public.zynth_strategies s
    LEFT JOIN public.users u ON u.id=s.trader_id
    LEFT JOIN public.zynth_trader_profiles tp ON tp.user_id=s.trader_id
  ),'[]'::jsonb);
END;
$function$;

-- New admin-created strategies no longer accept or seed any naira starting balance.
DROP FUNCTION IF EXISTS public.zynth_admin_set_strategy(uuid,uuid,text,text,uuid,numeric,numeric,numeric,text);
CREATE FUNCTION public.zynth_admin_set_strategy(
  p_admin_id uuid,p_strategy_id uuid,p_name text,p_description text,
  p_trader_id uuid,p_minimum_investment numeric,p_maximum_investment numeric,p_status text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path='public','pg_temp'
AS $function$
DECLARE
  sid uuid:=p_strategy_id;
  s public.zynth_strategies%rowtype;
  has_activity boolean;
BEGIN
  IF auth.uid() IS NULL OR auth.uid()<>p_admin_id
     OR NOT public.zynth_has_role(auth.uid(),'admin')
     OR NOT EXISTS(SELECT 1 FROM public.users WHERE id=auth.uid() AND account_status='active')
  THEN RAISE EXCEPTION 'ADMIN_AUTHORIZATION_REQUIRED'; END IF;

  IF coalesce(length(btrim(p_name)),0)<2 THEN RAISE EXCEPTION 'STRATEGY_NAME_REQUIRED'; END IF;
  IF p_status NOT IN ('pending_review','active','paused','archived') THEN RAISE EXCEPTION 'INVALID_STRATEGY_STATUS'; END IF;
  IF p_trader_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.users u
    JOIN public.zynth_trader_profiles tp ON tp.user_id=u.id
    WHERE u.id=p_trader_id
      AND (u.role='trader' OR public.zynth_has_role(u.id,'trader'))
      AND u.account_status='active' AND tp.status='active'
  ) THEN RAISE EXCEPTION 'TRADER_NOT_ACTIVE'; END IF;

  IF sid IS NULL THEN
    IF p_trader_id IS NULL THEN RAISE EXCEPTION 'TRADER_REQUIRED'; END IF;
    IF p_minimum_investment IS NULL OR p_minimum_investment<=0 THEN RAISE EXCEPTION 'MINIMUM_INVESTMENT_MUST_BE_POSITIVE'; END IF;
    IF p_maximum_investment IS NOT NULL AND p_maximum_investment<p_minimum_investment THEN RAISE EXCEPTION 'MAXIMUM_BELOW_MINIMUM'; END IF;
    IF p_status='pending_review' THEN RAISE EXCEPTION 'ADMIN_CANNOT_CREATE_PENDING_REVIEW'; END IF;

    INSERT INTO public.zynth_strategies(
      name,description,trader_id,current_reported_balance,starting_nav,nav,
      total_units,high_water_mark,minimum_investment,maximum_investment,status
    ) VALUES(
      left(btrim(p_name),120),left(coalesce(p_description,''),2000),p_trader_id,
      0,1,1,0,1,p_minimum_investment,p_maximum_investment,p_status
    ) RETURNING id INTO sid;
  ELSE
    SELECT * INTO s FROM public.zynth_strategies WHERE id=sid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'STRATEGY_NOT_FOUND'; END IF;

    has_activity :=
      EXISTS(SELECT 1 FROM public.zynth_investments WHERE strategy_id=sid)
      OR EXISTS(SELECT 1 FROM public.zynth_daily_reports WHERE strategy_id=sid)
      OR EXISTS(SELECT 1 FROM public.zynth_settlements WHERE strategy_id=sid);

    IF has_activity THEN
      IF p_trader_id IS DISTINCT FROM s.trader_id THEN RAISE EXCEPTION 'TRADER_LOCKED_AFTER_ACTIVITY'; END IF;
      IF p_minimum_investment IS DISTINCT FROM s.minimum_investment
         OR p_maximum_investment IS DISTINCT FROM s.maximum_investment
      THEN RAISE EXCEPTION 'INVESTMENT_LIMITS_LOCKED'; END IF;
    ELSE
      IF p_trader_id IS NULL THEN RAISE EXCEPTION 'TRADER_REQUIRED'; END IF;
      IF p_minimum_investment IS NULL OR p_minimum_investment<=0 THEN RAISE EXCEPTION 'MINIMUM_INVESTMENT_MUST_BE_POSITIVE'; END IF;
      IF p_maximum_investment IS NOT NULL AND p_maximum_investment<p_minimum_investment THEN RAISE EXCEPTION 'MAXIMUM_BELOW_MINIMUM'; END IF;
      UPDATE public.zynth_strategies
      SET trader_id=p_trader_id,minimum_investment=p_minimum_investment,
          maximum_investment=p_maximum_investment
      WHERE id=sid;
    END IF;

    IF s.status='archived' AND p_status<>'archived' THEN RAISE EXCEPTION 'ARCHIVED_STRATEGY_IS_TERMINAL'; END IF;
    IF p_status='archived' AND EXISTS(
      SELECT 1 FROM public.zynth_investments WHERE strategy_id=sid AND status='active'
    ) THEN RAISE EXCEPTION 'ACTIVE_INVESTORS_BLOCK_ARCHIVE'; END IF;

    UPDATE public.zynth_strategies
    SET name=left(btrim(p_name),120),
        description=left(coalesce(p_description,''),2000),
        status=p_status,updated_at=now()
    WHERE id=sid;
  END IF;

  INSERT INTO public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
  VALUES(p_admin_id,'strategy.saved','zynth_strategy',sid,
    jsonb_build_object('name',left(btrim(p_name),120),'trader_id',p_trader_id,'status',p_status));

  RETURN (SELECT jsonb_build_object('strategy',to_jsonb(x)) FROM public.zynth_strategies x WHERE x.id=sid);
END;
$function$;

REVOKE ALL ON FUNCTION public.zynth_admin_set_strategy(uuid,uuid,text,text,uuid,numeric,numeric,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.zynth_admin_set_strategy(uuid,uuid,text,text,uuid,numeric,numeric,text) TO authenticated,service_role;

-- Trader-proposed strategies use the same NAV 1.0000 baseline and no seed balance.
DROP FUNCTION IF EXISTS public.zynth_trader_create_strategy(uuid,text,text,numeric,numeric,numeric);
CREATE FUNCTION public.zynth_trader_create_strategy(
  p_trader_id uuid,p_name text,p_description text,p_minimum numeric,p_maximum numeric DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path='public','pg_temp'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR auth.uid()<>p_trader_id THEN RAISE EXCEPTION 'AUTHORIZATION_REQUIRED'; END IF;
  IF NOT public.zynth_has_role(auth.uid(),'trader') THEN RAISE EXCEPTION 'TRADER_ACCESS_REQUIRED'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.users WHERE id=p_trader_id AND account_status='active') THEN RAISE EXCEPTION 'TRADER_ACCESS_REQUIRED'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.zynth_trader_profiles WHERE user_id=p_trader_id AND status='active') THEN RAISE EXCEPTION 'TRADER_PROFILE_NOT_ACTIVE'; END IF;
  IF coalesce(length(btrim(p_name)),0)<2 THEN RAISE EXCEPTION 'STRATEGY_NAME_REQUIRED'; END IF;
  IF p_minimum IS NULL OR p_minimum<=0 THEN RAISE EXCEPTION 'MINIMUM_INVESTMENT_MUST_BE_POSITIVE'; END IF;
  IF p_maximum IS NOT NULL AND p_maximum<p_minimum THEN RAISE EXCEPTION 'MAXIMUM_BELOW_MINIMUM'; END IF;

  INSERT INTO public.zynth_strategies(
    name,description,trader_id,current_reported_balance,starting_nav,nav,
    total_units,high_water_mark,minimum_investment,maximum_investment,status
  ) VALUES(
    left(btrim(p_name),120),left(coalesce(p_description,''),2000),p_trader_id,
    0,1,1,0,1,p_minimum,p_maximum,'pending_review'
  ) RETURNING id INTO v_id;

  INSERT INTO public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
  VALUES(p_trader_id,'strategy.proposed','zynth_strategy',v_id,
    jsonb_build_object('name',left(btrim(p_name),120),'status','pending_review','starting_nav',1));

  RETURN jsonb_build_object('success',true,'strategy_id',v_id,'status','pending_review','nav',1);
END;
$function$;

REVOKE ALL ON FUNCTION public.zynth_trader_create_strategy(uuid,text,text,numeric,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.zynth_trader_create_strategy(uuid,text,text,numeric,numeric) TO authenticated,service_role;

-- The first trader report supplies actual account equity; no strategy seed balance is used.
DROP FUNCTION IF EXISTS public.zynth_submit_daily_report(uuid,date,numeric,numeric,numeric,text,boolean,numeric,numeric);
CREATE FUNCTION public.zynth_submit_daily_report(
  p_strategy_id uuid,
  p_report_date date DEFAULT NULL,
  p_closing_balance numeric DEFAULT NULL,
  p_external_deposit numeric DEFAULT 0,
  p_external_withdrawal numeric DEFAULT 0,
  p_note text DEFAULT NULL,
  p_positions_flat boolean DEFAULT false,
  p_realized_pnl numeric DEFAULT 0,
  p_unrealized_pnl numeric DEFAULT 0,
  p_opening_balance numeric DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  s public.zynth_strategies%rowtype;
  cfg record;
  local_now timestamp;
  local_date date;
  local_time time;
  cycle_date date;
  start_t time;
  end_t time;
  opening numeric;
  prior_unrealized numeric;
  expected_pnl numeric;
  reported_pnl numeric;
  rid uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'AUTHORIZATION_REQUIRED'; END IF;
  IF NOT public.zynth_has_role(auth.uid(),'trader') THEN RAISE EXCEPTION 'TRADER_ACCESS_REQUIRED'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.users WHERE id=auth.uid() AND account_status='active') THEN RAISE EXCEPTION 'TRADER_ACCESS_REQUIRED'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.zynth_trader_profiles tp WHERE tp.user_id=auth.uid() AND tp.status IN ('approved','active')) THEN RAISE EXCEPTION 'TRADER_PROFILE_REQUIRED'; END IF;

  SELECT * INTO cfg FROM public.system_settings LIMIT 1;
  start_t:=coalesce(cfg.trader_report_start_time,'06:00:00');
  end_t:=coalesce(cfg.trader_report_end_time,'23:00:00');
  SELECT * INTO s FROM public.zynth_strategies WHERE id=p_strategy_id AND trader_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TRADER_STRATEGY_NOT_FOUND'; END IF;
  IF s.status<>'active' THEN RAISE EXCEPTION 'STRATEGY_NOT_ACTIVE'; END IF;

  local_now:=now() AT TIME ZONE coalesce(nullif(s.timezone,''),nullif(cfg.settlement_timezone,''),'Africa/Lagos');
  local_date:=local_now::date;
  local_time:=local_now::time;
  IF start_t=end_t THEN RAISE EXCEPTION 'REPORTING_WINDOW_INVALID';
  ELSIF start_t<end_t THEN
    IF local_time<start_t OR local_time>=end_t THEN RAISE EXCEPTION 'REPORTING_WINDOW_CLOSED'; END IF;
    cycle_date:=local_date;
  ELSE
    IF local_time>=start_t THEN cycle_date:=local_date;
    ELSIF local_time<end_t THEN cycle_date:=local_date-1;
    ELSE RAISE EXCEPTION 'REPORTING_WINDOW_CLOSED';
    END IF;
  END IF;

  IF p_closing_balance IS NULL OR p_closing_balance<0
     OR p_external_deposit<0 OR p_external_withdrawal<0
     OR p_realized_pnl IS NULL OR p_unrealized_pnl IS NULL
  THEN RAISE EXCEPTION 'INVALID_REPORT'; END IF;

  IF EXISTS(
    SELECT 1 FROM public.zynth_daily_reports
    WHERE strategy_id=s.id AND report_cycle_date=cycle_date
      AND status IN ('pending','confirmed')
  ) THEN RAISE EXCEPTION 'REPORT_ALREADY_EXISTS'; END IF;

  IF nullif(s.current_reported_balance,0) IS NULL
     AND NOT EXISTS(
       SELECT 1 FROM public.zynth_daily_reports
       WHERE strategy_id=s.id AND status='confirmed'
     )
     AND EXISTS(
       SELECT 1 FROM public.zynth_daily_reports
       WHERE strategy_id=s.id AND status='pending'
     )
  THEN RAISE EXCEPTION 'FIRST_REPORT_PENDING'; END IF;

  opening:=coalesce(
    (SELECT closing_balance FROM public.zynth_daily_reports
      WHERE strategy_id=s.id AND status='confirmed' AND report_cycle_date<cycle_date
      ORDER BY report_cycle_date DESC LIMIT 1),
    nullif(s.current_reported_balance,0)
  );
  IF opening IS NULL THEN
    IF p_opening_balance IS NULL OR p_opening_balance<=0 THEN
      RAISE EXCEPTION 'FIRST_REPORT_OPENING_BALANCE_REQUIRED';
    END IF;
    opening:=p_opening_balance;
  END IF;

  prior_unrealized:=coalesce(
    (SELECT unrealized_pnl FROM public.zynth_daily_reports
      WHERE strategy_id=s.id AND status='confirmed' AND report_cycle_date<cycle_date
      ORDER BY report_cycle_date DESC LIMIT 1),0
  );
  expected_pnl:=round(p_realized_pnl+(p_unrealized_pnl-prior_unrealized),8);
  reported_pnl:=round(p_closing_balance-opening-(p_external_deposit-p_external_withdrawal),8);
  IF abs(reported_pnl-expected_pnl)>0.01 THEN
    RAISE EXCEPTION 'REPORT_PNL_RECONCILIATION_MISMATCH: expected %, reported %',expected_pnl,reported_pnl;
  END IF;

  INSERT INTO public.zynth_daily_reports(
    strategy_id,trader_id,report_date,report_cycle_date,opening_balance,closing_balance,
    external_deposit,external_withdrawal,trading_pnl,realized_pnl,unrealized_pnl,
    prior_unrealized_pnl,return_pct,note,positions_flat
  ) VALUES(
    s.id,auth.uid(),cycle_date,cycle_date,opening,p_closing_balance,
    p_external_deposit,p_external_withdrawal,reported_pnl,p_realized_pnl,p_unrealized_pnl,
    prior_unrealized,case when opening=0 then 0 else reported_pnl/opening*100 end,
    p_note,coalesce(p_positions_flat,false)
  ) RETURNING id INTO rid;

  RETURN jsonb_build_object(
    'report_id',rid,'report_date',cycle_date,'opening_balance',opening,
    'closing_balance',p_closing_balance,'trading_pnl',reported_pnl,
    'realized_pnl',p_realized_pnl,'unrealized_pnl',p_unrealized_pnl,
    'prior_unrealized_pnl',prior_unrealized,
    'report_window_start',start_t,'report_window_end',end_t
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.zynth_submit_daily_report(uuid,date,numeric,numeric,numeric,text,boolean,numeric,numeric,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.zynth_submit_daily_report(uuid,date,numeric,numeric,numeric,text,boolean,numeric,numeric,numeric) TO authenticated,service_role;

-- Automated validated reports now require an established account-equity baseline.
CREATE OR REPLACE FUNCTION public.zynth_admin_trade_verify(
  p_admin_id uuid,p_run_id uuid,p_approve boolean,p_reason text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path='public','pg_temp'
AS $function$
DECLARE
  r public.zynth_trade_runs%rowtype;
  inst public.zynth_trade_instances%rowtype;
  s public.zynth_strategies%rowtype;
  report_id uuid;
  opening numeric;
  closing numeric;
  pnl numeric;
  settlement_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR auth.uid()<>p_admin_id
     OR NOT EXISTS(SELECT 1 FROM public.users WHERE id=auth.uid() AND role='admin' AND account_status='active')
  THEN RAISE EXCEPTION 'ADMIN_AUTHORIZATION_REQUIRED'; END IF;

  SELECT * INTO r FROM public.zynth_trade_runs WHERE id=p_run_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TRADE_RUN_NOT_FOUND'; END IF;
  IF r.status<>'pending_verification' THEN RAISE EXCEPTION 'TRADE_RUN_NOT_PENDING'; END IF;

  SELECT * INTO inst FROM public.zynth_trade_instances WHERE id=r.instance_id FOR UPDATE;
  SELECT * INTO s FROM public.zynth_strategies WHERE id=r.strategy_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'STRATEGY_NOT_FOUND'; END IF;

  IF NOT p_approve THEN
    UPDATE public.zynth_trade_runs
    SET status='rejected',verified_at=now(),verified_by=p_admin_id,
        rejection_reason=coalesce(nullif(btrim(p_reason),''),'Rejected by operations.'),
        updated_at=now()
    WHERE id=r.id;
    INSERT INTO public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
    VALUES(p_admin_id,'zynth_trade.run_rejected','zynth_trade_run',r.id,
      jsonb_build_object('instance_id',r.instance_id,'cycle_date',r.cycle_date,
        'generated_return_pct',r.generated_return_pct,'source_mode',r.source_mode));
    RETURN jsonb_build_object('run_id',r.id,'status','rejected');
  END IF;

  IF r.source_mode<>'validated_source' THEN RAISE EXCEPTION 'ZYNTH_TRADE_SOURCE_NOT_VALIDATED'; END IF;

  SELECT id INTO report_id FROM public.zynth_daily_reports WHERE zynth_trade_run_id=r.id FOR UPDATE;
  IF report_id IS NULL THEN
    opening:=nullif(s.current_reported_balance,0);
    IF opening IS NULL OR opening<=0 THEN RAISE EXCEPTION 'NO_OPENING_BALANCE'; END IF;
    pnl:=round(opening*(r.generated_return_pct/100),8);
    closing:=round(opening+pnl,8);
    IF closing<=0 THEN RAISE EXCEPTION 'NAV_WOULD_BE_NONPOSITIVE'; END IF;

    INSERT INTO public.zynth_daily_reports(
      strategy_id,trader_id,report_date,report_cycle_date,opening_balance,closing_balance,
      external_deposit,external_withdrawal,trading_pnl,realized_pnl,unrealized_pnl,
      prior_unrealized_pnl,return_pct,note,positions_flat,status,report_source,zynth_trade_run_id
    ) VALUES(
      s.id,NULL,r.cycle_date,r.cycle_date,opening,closing,0,0,pnl,pnl,0,0,
      r.generated_return_pct,'ZYNTH Trade automated report; validated source.',true,
      'pending','zynth_trade',r.id
    ) RETURNING id INTO report_id;
  END IF;

  settlement_result:=public.zynth_admin_settle_report(report_id,p_admin_id);
  INSERT INTO public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
  VALUES(p_admin_id,'zynth_trade.run_approved','zynth_trade_run',r.id,
    jsonb_build_object('report_id',report_id,'settlement',settlement_result));

  RETURN jsonb_build_object('run_id',r.id,'status','approved','report_id',report_id,'settlement',settlement_result);
END;
$function$;

CREATE OR REPLACE FUNCTION public.zynth_trade_prepare_report(p_admin_id uuid,p_run_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path='public','pg_temp'
AS $function$
DECLARE
  r public.zynth_trade_runs%rowtype;
  inst public.zynth_trade_instances%rowtype;
  s public.zynth_strategies%rowtype;
  report_id uuid;
  opening numeric;
  closing numeric;
  pnl numeric;
BEGIN
  IF auth.uid() IS NULL OR auth.uid()<>p_admin_id
     OR NOT EXISTS(SELECT 1 FROM public.users WHERE id=auth.uid() AND role='admin' AND account_status='active')
  THEN RAISE EXCEPTION 'ADMIN_AUTHORIZATION_REQUIRED'; END IF;

  SELECT * INTO r FROM public.zynth_trade_runs WHERE id=p_run_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TRADE_RUN_NOT_FOUND'; END IF;
  IF r.status<>'scheduled' THEN RETURN jsonb_build_object('run_id',r.id,'status',r.status); END IF;

  SELECT * INTO inst FROM public.zynth_trade_instances WHERE id=r.instance_id;
  SELECT * INTO s FROM public.zynth_strategies WHERE id=r.strategy_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'STRATEGY_NOT_FOUND'; END IF;
  IF s.status<>'active' THEN RAISE EXCEPTION 'STRATEGY_NOT_ACTIVE'; END IF;

  IF r.source_mode<>'validated_source' THEN
    UPDATE public.zynth_trade_runs
    SET status='pending_verification',submitted_at=now(),updated_at=now()
    WHERE id=r.id;
    RETURN jsonb_build_object('run_id',r.id,'status','pending_verification','nav_impact',false,
      'reason','simulation_source_requires_explicit_validation');
  END IF;

  opening:=nullif(s.current_reported_balance,0);
  IF opening IS NULL OR opening<=0 THEN RAISE EXCEPTION 'NO_OPENING_BALANCE'; END IF;
  pnl:=round(opening*(r.generated_return_pct/100),8);
  closing:=round(opening+pnl,8);
  IF closing<=0 THEN RAISE EXCEPTION 'NAV_WOULD_BE_NONPOSITIVE'; END IF;

  INSERT INTO public.zynth_daily_reports(
    strategy_id,trader_id,report_date,report_cycle_date,opening_balance,closing_balance,
    external_deposit,external_withdrawal,trading_pnl,realized_pnl,unrealized_pnl,
    prior_unrealized_pnl,return_pct,note,positions_flat,status,report_source,zynth_trade_run_id
  ) VALUES(
    s.id,NULL,r.cycle_date,r.cycle_date,opening,closing,0,0,pnl,pnl,0,0,
    r.generated_return_pct,'ZYNTH Trade automated report; validated source.',true,
    'pending','zynth_trade',r.id
  ) RETURNING id INTO report_id;

  UPDATE public.zynth_trade_runs
  SET status='pending_verification',submitted_at=now(),updated_at=now()
  WHERE id=r.id;

  RETURN jsonb_build_object('run_id',r.id,'status','pending_verification','report_id',report_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.zynth_trade_scheduler_tick()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path='public','pg_temp'
AS $function$
DECLARE
  inst record;
  run record;
  cycle_date date;
  generated jsonb;
  created_count integer:=0;
  existing_count integer:=0;
  failed_count integer:=0;
  submitted_count integer:=0;
  v_opening numeric;
  v_pnl numeric;
  v_closing numeric;
  v_prior_unrealized numeric:=0;
  v_tz text;
BEGIN
  IF auth.role()<>'service_role' THEN RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED'; END IF;

  SELECT coalesce(settlement_timezone,'Africa/Lagos') INTO v_tz
  FROM public.system_settings LIMIT 1;
  v_tz:=coalesce(v_tz,'Africa/Lagos');
  cycle_date:=(now() AT TIME ZONE v_tz)::date;

  FOR inst IN SELECT * FROM public.zynth_trade_instances WHERE status='active' LOOP
    BEGIN
      IF NOT inst.weekend_reporting AND extract(isodow FROM cycle_date) IN (6,7) THEN CONTINUE; END IF;
      generated:=public.zynth_trade_generate_daily(NULL,inst.id,cycle_date);
      IF coalesce((generated->>'created')::boolean,false) THEN created_count:=created_count+1;
      ELSE existing_count:=existing_count+1; END IF;
    EXCEPTION WHEN OTHERS THEN
      failed_count:=failed_count+1;
      INSERT INTO public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
      VALUES(NULL,'zynth_trade.scheduler_error','zynth_trade_instance',inst.id,
        jsonb_build_object('error',sqlerrm,'cycle_date',cycle_date));
    END;
  END LOOP;

  FOR run IN
    SELECT tr.*,ti.status instance_status
    FROM public.zynth_trade_runs tr
    JOIN public.zynth_trade_instances ti ON ti.id=tr.instance_id
    WHERE tr.status='scheduled' AND tr.scheduled_at<=now() AND ti.status='active'
    FOR UPDATE
  LOOP
    BEGIN
      IF run.source_mode='validated_source' THEN
        SELECT nullif(s.current_reported_balance,0)
        INTO v_opening FROM public.zynth_strategies s
        WHERE s.id=run.strategy_id FOR UPDATE;

        IF v_opening IS NULL OR v_opening<=0 THEN
          INSERT INTO public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
          VALUES(NULL,'zynth_trade.run_waiting_for_initial_equity','zynth_trade_run',run.id,
            jsonb_build_object('strategy_id',run.strategy_id,'cycle_date',run.cycle_date));
          CONTINUE;
        END IF;

        v_pnl:=round(v_opening*(run.generated_return_pct/100),8);
        v_closing:=round(v_opening+v_pnl,8);
        IF v_closing<=0 THEN
          UPDATE public.zynth_trade_runs
          SET status='failed',attempt_count=attempt_count+1,last_error='NAV_WOULD_BE_NONPOSITIVE',updated_at=now()
          WHERE id=run.id;
          failed_count:=failed_count+1;
          CONTINUE;
        END IF;

        SELECT coalesce(unrealized_pnl,0) INTO v_prior_unrealized
        FROM public.zynth_daily_reports
        WHERE strategy_id=run.strategy_id AND status='confirmed' AND report_cycle_date<run.cycle_date
        ORDER BY report_cycle_date DESC LIMIT 1;

        INSERT INTO public.zynth_daily_reports(
          strategy_id,trader_id,report_date,report_cycle_date,opening_balance,closing_balance,
          external_deposit,external_withdrawal,trading_pnl,realized_pnl,unrealized_pnl,
          prior_unrealized_pnl,return_pct,note,positions_flat,status,report_source,zynth_trade_run_id
        ) VALUES(
          run.strategy_id,NULL,run.cycle_date,run.cycle_date,v_opening,v_closing,0,0,v_pnl,v_pnl,0,
          v_prior_unrealized,run.generated_return_pct,'ZYNTH Trade automated report; validated source.',true,
          'pending','zynth_trade',run.id
        ) ON CONFLICT (zynth_trade_run_id) WHERE zynth_trade_run_id IS NOT NULL DO NOTHING;
      END IF;

      UPDATE public.zynth_trade_runs
      SET status='pending_verification',submitted_at=now(),updated_at=now()
      WHERE id=run.id AND status='scheduled';
      IF FOUND THEN submitted_count:=submitted_count+1; END IF;

      INSERT INTO public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
      VALUES(NULL,'zynth_trade.run_submitted','zynth_trade_run',run.id,
        jsonb_build_object('scheduled_at',run.scheduled_at,'source_mode',run.source_mode,
          'nav_impact',run.source_mode='validated_source'));
    EXCEPTION WHEN OTHERS THEN
      failed_count:=failed_count+1;
      UPDATE public.zynth_trade_runs
      SET status='failed',attempt_count=attempt_count+1,last_error=left(sqlerrm,1000),updated_at=now()
      WHERE id=run.id;
      INSERT INTO public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
      VALUES(NULL,'zynth_trade.scheduler_submission_error','zynth_trade_run',run.id,
        jsonb_build_object('error',sqlerrm));
    END;
  END LOOP;

  RETURN jsonb_build_object('cycle_date',cycle_date,'created',created_count,
    'existing',existing_count,'submitted',submitted_count,'failed',failed_count);
END;
$function$;

-- Compatibility phase: zero the retired seed field but retain its column until the
-- application deployment has switched to the new RPC signatures.
UPDATE public.zynth_strategies SET starting_balance=0 WHERE starting_balance IS DISTINCT FROM 0;
ALTER TABLE public.zynth_strategies ALTER COLUMN starting_balance SET DEFAULT 0;
ALTER TABLE public.zynth_strategies ALTER COLUMN starting_nav SET DEFAULT 1;
ALTER TABLE public.zynth_strategies ALTER COLUMN nav SET DEFAULT 1;
ALTER TABLE public.zynth_strategies ALTER COLUMN high_water_mark SET DEFAULT 1;

COMMENT ON COLUMN public.zynth_strategies.nav IS
  'Current strategy net asset value per unit; starts at 1.0000 and is not a currency amount.';
COMMENT ON COLUMN public.zynth_strategies.starting_nav IS
  'Initial strategy NAV per unit; new strategies start at 1.0000.';
COMMENT ON COLUMN public.zynth_strategies.current_reported_balance IS
  'Latest confirmed trader-reported account equity in strategy currency; separate from NAV per unit.';
COMMENT ON COLUMN public.zynth_strategies.total_units IS
  'Total outstanding strategy investment units; multiplied inversely to NAV when unit denomination is rebased.';


-- Temporary compatibility overloads for the currently deployed application.
-- They deliberately ignore the retired starting-balance input.
CREATE FUNCTION public.zynth_admin_set_strategy(
  p_admin_id uuid,p_strategy_id uuid,p_name text,p_description text,
  p_trader_id uuid,p_starting_balance numeric,p_minimum_investment numeric,
  p_maximum_investment numeric,p_status text
) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER
SET search_path='public','pg_temp'
AS $function$
  SELECT public.zynth_admin_set_strategy(
    p_admin_id,p_strategy_id,p_name,p_description,p_trader_id,
    p_minimum_investment,p_maximum_investment,p_status
  );
$function$;
REVOKE ALL ON FUNCTION public.zynth_admin_set_strategy(uuid,uuid,text,text,uuid,numeric,numeric,numeric,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.zynth_admin_set_strategy(uuid,uuid,text,text,uuid,numeric,numeric,numeric,text) TO authenticated,service_role;

CREATE FUNCTION public.zynth_trader_create_strategy(
  p_trader_id uuid,p_name text,p_description text,p_starting_balance numeric,
  p_minimum numeric,p_maximum numeric
) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER
SET search_path='public','pg_temp'
AS $function$
  SELECT public.zynth_trader_create_strategy(p_trader_id,p_name,p_description,p_minimum,p_maximum);
$function$;
REVOKE ALL ON FUNCTION public.zynth_trader_create_strategy(uuid,text,text,numeric,numeric,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.zynth_trader_create_strategy(uuid,text,text,numeric,numeric,numeric) TO authenticated,service_role;

CREATE FUNCTION public.zynth_submit_daily_report(
  p_strategy_id uuid,p_report_date date,p_closing_balance numeric,
  p_external_deposit numeric,p_external_withdrawal numeric,p_note text,
  p_positions_flat boolean,p_realized_pnl numeric,p_unrealized_pnl numeric
) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER
SET search_path='public','pg_temp'
AS $function$
  SELECT public.zynth_submit_daily_report(
    p_strategy_id,p_report_date,p_closing_balance,p_external_deposit,
    p_external_withdrawal,p_note,p_positions_flat,p_realized_pnl,
    p_unrealized_pnl,NULL
  );
$function$;
REVOKE ALL ON FUNCTION public.zynth_submit_daily_report(uuid,date,numeric,numeric,numeric,text,boolean,numeric,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.zynth_submit_daily_report(uuid,date,numeric,numeric,numeric,text,boolean,numeric,numeric) TO authenticated,service_role;
