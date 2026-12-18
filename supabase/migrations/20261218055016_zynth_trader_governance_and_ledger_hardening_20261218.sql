-- Trader authorization now respects profile status; the follow-up migration fixes the role-table column names.
CREATE OR REPLACE FUNCTION public.zynth_has_role(p_user_id uuid, p_role_key text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_has_role boolean;
BEGIN
  IF p_user_id IS NULL OR p_role_key IS NULL THEN RETURN false; END IF;
  IF auth.uid() IS NOT NULL AND p_user_id IS DISTINCT FROM auth.uid() THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id=p_user_id AND u.account_status='active') THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.zynth_roles r WHERE r.role_key=p_role_key AND r.is_active=true) THEN RETURN false; END IF;

  SELECT
    EXISTS (SELECT 1 FROM public.zynth_user_roles ur WHERE ur.user_id=p_user_id AND ur.role_key=p_role_key AND ur.is_active=true)
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id=p_user_id AND u.role::text=p_role_key)
  INTO v_has_role;

  IF NOT v_has_role THEN RETURN false; END IF;
  IF p_role_key='trader' AND EXISTS (
    SELECT 1 FROM public.zynth_trader_profiles tp
    WHERE tp.user_id=p_user_id AND tp.status <> 'active'
  ) THEN
    RETURN false;
  END IF;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.zynth_admin_save_trader_rule(
  p_admin_id uuid,p_title text,p_content text,p_requires_reacknowledgement boolean,p_publish boolean
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_version integer;
  v_rule public.zynth_trader_rule_documents%ROWTYPE;
  v_title text := COALESCE(NULLIF(BTRIM(p_title),''),'ZYNTH Trader Rules & Standards');
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_admin_id OR NOT public.zynth_has_role(p_admin_id,'admin') THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;
  IF NULLIF(BTRIM(p_content),'') IS NULL OR char_length(p_content)>100000 THEN RAISE EXCEPTION 'INVALID_RULE_CONTENT'; END IF;
  IF char_length(v_title)>200 THEN RAISE EXCEPTION 'INVALID_RULE_TITLE'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('zynth_trader_rule_documents_version'));
  SELECT COALESCE(MAX(version),0)+1 INTO v_version FROM public.zynth_trader_rule_documents;
  IF COALESCE(p_publish,false) THEN
    UPDATE public.zynth_trader_rule_documents SET status='archived',updated_at=pg_catalog.now() WHERE status='published';
  END IF;
  INSERT INTO public.zynth_trader_rule_documents
    (version,title,content,requires_reacknowledgement,status,published_at,created_by,updated_at)
  VALUES
    (v_version,v_title,p_content,COALESCE(p_requires_reacknowledgement,true),
     CASE WHEN COALESCE(p_publish,false) THEN 'published' ELSE 'draft' END,
     CASE WHEN COALESCE(p_publish,false) THEN pg_catalog.now() ELSE NULL END,p_admin_id,pg_catalog.now())
  RETURNING * INTO v_rule;
  RETURN pg_catalog.to_jsonb(v_rule);
END;
$function$;

CREATE OR REPLACE FUNCTION public.zynth_admin_trader_discipline(
  p_admin_id uuid,p_trader_id uuid,p_action_type text,p_severity text,p_reason text,p_details text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_type text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_action_type,'')));
  v_severity text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_severity,'medium')));
  v_reason text := pg_catalog.btrim(COALESCE(p_reason,''));
  v_details text := COALESCE(p_details,'');
  v_warning_number integer := NULL;
  v_action public.zynth_trader_disciplinary_actions%ROWTYPE;
  v_profile public.zynth_trader_profiles%ROWTYPE;
  v_terminated boolean := false;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_admin_id OR NOT public.zynth_has_role(p_admin_id,'admin') THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;
  IF v_type NOT IN ('warning','suspension','termination','reinstatement','note') THEN RAISE EXCEPTION 'INVALID_DISCIPLINARY_ACTION'; END IF;
  IF v_severity NOT IN ('low','medium','high','critical') THEN RAISE EXCEPTION 'INVALID_DISCIPLINARY_SEVERITY'; END IF;
  IF v_reason='' OR char_length(v_reason)>500 OR char_length(v_details)>5000 THEN RAISE EXCEPTION 'INVALID_DISCIPLINARY_TEXT'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('zynth_trader_discipline'),pg_catalog.hashtext(p_trader_id::text));
  SELECT * INTO v_profile FROM public.zynth_trader_profiles WHERE user_id=p_trader_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TRADER_PROFILE_NOT_FOUND'; END IF;
  IF v_type='warning' THEN
    SELECT COALESCE(MAX(warning_number),0)+1 INTO v_warning_number
    FROM public.zynth_trader_disciplinary_actions
    WHERE trader_id=p_trader_id AND action_type='warning' AND status='active';
  END IF;
  INSERT INTO public.zynth_trader_disciplinary_actions
    (trader_id,action_type,warning_number,severity,reason,details,issued_by)
  VALUES (p_trader_id,v_type,v_warning_number,v_severity,v_reason,NULLIF(v_details,''),p_admin_id)
  RETURNING * INTO v_action;
  IF v_type='warning' AND v_warning_number>=3 THEN
    IF NOT EXISTS (SELECT 1 FROM public.zynth_trader_disciplinary_actions WHERE trader_id=p_trader_id AND action_type='termination' AND status='active') THEN
      INSERT INTO public.zynth_trader_disciplinary_actions
        (trader_id,action_type,warning_number,severity,reason,details,issued_by)
      VALUES (p_trader_id,'termination',3,'critical','Terminated after three active formal warnings',
        'Automatic termination after the third active formal warning.',p_admin_id);
      v_terminated := true;
    END IF;
    UPDATE public.zynth_trader_profiles SET status='restricted',restricted_reason='Terminated after three active formal warnings',updated_at=pg_catalog.now() WHERE user_id=p_trader_id;
  ELSIF v_type='termination' THEN
    UPDATE public.zynth_trader_profiles SET status='restricted',restricted_reason=v_reason,updated_at=pg_catalog.now() WHERE user_id=p_trader_id;
  ELSIF v_type='suspension' THEN
    UPDATE public.zynth_trader_profiles SET status='suspended',restricted_reason=v_reason,updated_at=pg_catalog.now() WHERE user_id=p_trader_id;
  ELSIF v_type='reinstatement' THEN
    UPDATE public.zynth_trader_profiles SET status='active',restricted_reason=NULL,updated_at=pg_catalog.now() WHERE user_id=p_trader_id;
  END IF;
  RETURN pg_catalog.jsonb_build_object('action',pg_catalog.to_jsonb(v_action),'terminated',v_terminated);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.zynth_admin_save_trader_rule(uuid,text,text,boolean,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.zynth_admin_save_trader_rule(uuid,text,text,boolean,boolean) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.zynth_admin_trader_discipline(uuid,uuid,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.zynth_admin_trader_discipline(uuid,uuid,text,text,text,text) TO authenticated, service_role;

DROP POLICY IF EXISTS trader_profile_self_update ON public.zynth_trader_profiles;
CREATE POLICY trader_profile_self_update ON public.zynth_trader_profiles
FOR UPDATE TO authenticated
USING (user_id=(SELECT auth.uid()) AND public.zynth_has_role((SELECT auth.uid()),'trader'))
WITH CHECK (user_id=(SELECT auth.uid()) AND public.zynth_has_role((SELECT auth.uid()),'trader'));

CREATE OR REPLACE FUNCTION private.zynth_touch_trader_profile_updated_at()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
BEGIN NEW.updated_at := pg_catalog.now(); RETURN NEW; END;
$function$;
DROP TRIGGER IF EXISTS zynth_touch_trader_profile_updated_at ON public.zynth_trader_profiles;
CREATE TRIGGER zynth_touch_trader_profile_updated_at BEFORE UPDATE ON public.zynth_trader_profiles
FOR EACH ROW EXECUTE FUNCTION private.zynth_touch_trader_profile_updated_at();
REVOKE EXECUTE ON FUNCTION private.zynth_touch_trader_profile_updated_at() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.zynth_touch_trader_profile_updated_at() TO authenticated, service_role;

DROP POLICY IF EXISTS trader_rule_ack_owner_insert ON public.zynth_trader_rule_acknowledgements;
CREATE POLICY trader_rule_ack_owner_insert ON public.zynth_trader_rule_acknowledgements
FOR INSERT TO authenticated
WITH CHECK (trader_id=(SELECT auth.uid()) AND public.zynth_has_role((SELECT auth.uid()),'trader')
 AND EXISTS (SELECT 1 FROM public.zynth_trader_rule_documents d WHERE d.id=document_id AND d.status='published'));
DROP POLICY IF EXISTS trader_rule_ack_owner_update ON public.zynth_trader_rule_acknowledgements;
CREATE POLICY trader_rule_ack_owner_update ON public.zynth_trader_rule_acknowledgements
FOR UPDATE TO authenticated
USING (trader_id=(SELECT auth.uid()) AND public.zynth_has_role((SELECT auth.uid()),'trader'))
WITH CHECK (trader_id=(SELECT auth.uid()) AND public.zynth_has_role((SELECT auth.uid()),'trader')
 AND EXISTS (SELECT 1 FROM public.zynth_trader_rule_documents d WHERE d.id=document_id AND d.status='published'));

CREATE OR REPLACE FUNCTION private.zynth_guard_trader_rule_ack()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT private.is_active_admin() THEN
    IF NEW.trader_id IS DISTINCT FROM auth.uid() OR NOT public.zynth_has_role(auth.uid(),'trader') THEN RAISE EXCEPTION 'TRADER_REQUIRED'; END IF;
    IF TG_OP='UPDATE' AND (NEW.trader_id IS DISTINCT FROM OLD.trader_id OR NEW.document_id IS DISTINCT FROM OLD.document_id) THEN
      RAISE EXCEPTION 'RULE_ACK_IDENTITY_IMMUTABLE';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.zynth_trader_rule_documents d WHERE d.id=NEW.document_id AND d.status='published') THEN
      RAISE EXCEPTION 'RULE_NOT_PUBLISHED';
    END IF;
    NEW.acknowledged_at := pg_catalog.now();
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS zynth_guard_trader_rule_ack ON public.zynth_trader_rule_acknowledgements;
CREATE TRIGGER zynth_guard_trader_rule_ack BEFORE INSERT OR UPDATE ON public.zynth_trader_rule_acknowledgements
FOR EACH ROW EXECUTE FUNCTION private.zynth_guard_trader_rule_ack();
REVOKE EXECUTE ON FUNCTION private.zynth_guard_trader_rule_ack() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.zynth_guard_trader_rule_ack() TO authenticated, service_role;

DO $privileges$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'transactions','zynth_investment_events','zynth_nav_history','zynth_profit_lots',
    'zynth_referral_codes','zynth_referral_rewards','zynth_referral_settings','zynth_referrals',
    'zynth_settlements','zynth_strategies'
  ] LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM PUBLIC, anon, authenticated',t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated',t);
    EXECUTE format('GRANT ALL PRIVILEGES ON TABLE public.%I TO service_role',t);
  END LOOP;
END;
$privileges$;

REVOKE ALL PRIVILEGES ON TABLE public.zynth_trade_instances FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.zynth_trade_runs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.zynth_trade_instances TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.zynth_trade_runs TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_trade_instances TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.zynth_trade_runs TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.zynth_trader_profiles FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.zynth_trader_profiles FROM authenticated;
GRANT SELECT ON TABLE public.zynth_trader_profiles TO authenticated;
GRANT UPDATE (display_name,bio,country,years_experience,markets,trading_style,holding_period,risk_management,typical_risk_pct,historical_drawdown_pct,broker_platform,track_record_url)
ON TABLE public.zynth_trader_profiles TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_trader_profiles TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.zynth_trader_rule_documents FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.zynth_trader_rule_documents FROM authenticated;
GRANT SELECT ON TABLE public.zynth_trader_rule_documents TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_trader_rule_documents TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.zynth_trader_disciplinary_actions FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.zynth_trader_disciplinary_actions FROM authenticated;
GRANT SELECT ON TABLE public.zynth_trader_disciplinary_actions TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_trader_disciplinary_actions TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.zynth_trader_rule_acknowledgements FROM PUBLIC, anon;
REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.zynth_trader_rule_acknowledgements FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.zynth_trader_rule_acknowledgements TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_trader_rule_acknowledgements TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.zynth_pwa_devices FROM PUBLIC, anon;
REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.zynth_pwa_devices FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.zynth_pwa_devices TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_pwa_devices TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.users FROM PUBLIC, anon;
REVOKE INSERT, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.users FROM authenticated;
GRANT SELECT ON TABLE public.users TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.users TO service_role;

DROP POLICY IF EXISTS zynth_investment_events_read ON public.zynth_investment_events;
CREATE POLICY zynth_investment_events_read ON public.zynth_investment_events
FOR SELECT TO authenticated USING (user_id=(SELECT auth.uid()) OR private.is_active_admin());

DROP POLICY IF EXISTS zynth_profit_lots_read ON public.zynth_profit_lots;
CREATE POLICY zynth_profit_lots_read ON public.zynth_profit_lots
FOR SELECT TO authenticated USING (user_id=(SELECT auth.uid()) OR private.is_active_admin());

DROP POLICY IF EXISTS zynth_settlements_read ON public.zynth_settlements;
CREATE POLICY zynth_settlements_read ON public.zynth_settlements
FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.zynth_investments i WHERE i.strategy_id=zynth_settlements.strategy_id AND i.user_id=(SELECT auth.uid()))
 OR private.is_active_admin());

DROP POLICY IF EXISTS zynth_trade_instances_admin_only ON public.zynth_trade_instances;
CREATE POLICY zynth_trade_instances_admin_only ON public.zynth_trade_instances
FOR ALL TO authenticated USING (private.is_active_admin()) WITH CHECK (private.is_active_admin());

DROP POLICY IF EXISTS zynth_trade_runs_admin_only ON public.zynth_trade_runs;
CREATE POLICY zynth_trade_runs_admin_only ON public.zynth_trade_runs
FOR ALL TO authenticated USING (private.is_active_admin()) WITH CHECK (private.is_active_admin());
