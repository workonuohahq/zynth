-- Applied to ZYNTH production on 2026-12-18; forward-only security hardening.
CREATE OR REPLACE FUNCTION private.is_active_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT public.zynth_has_role((SELECT auth.uid()), 'admin');
$function$


CREATE OR REPLACE FUNCTION public.zynth_guard_active_account_financial_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = NEW.user_id
      AND u.account_status = 'active'
  ) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED';
  END IF;
  RETURN NEW;
END;
$function$


CREATE OR REPLACE FUNCTION public.zynth_guard_mt5_credentials_owner_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'AUTHORIZATION_REQUIRED';
  END IF;

  IF public.zynth_has_role(v_uid, 'admin') THEN
    RETURN NEW;
  END IF;

  IF NOT public.zynth_has_role(v_uid, 'trader') THEN
    RAISE EXCEPTION 'TRADER_ROLE_REQUIRED';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'AUTHORIZATION_REQUIRED';
    END IF;
    IF NULLIF(BTRIM(NEW.mt5_login), '') IS NULL
      OR NULLIF(BTRIM(NEW.mt5_server), '') IS NULL
      OR NULLIF(BTRIM(NEW.investor_password_ciphertext), '') IS NULL THEN
      RAISE EXCEPTION 'INVALID_MT5_CREDENTIALS';
    END IF;
    IF NEW.status IS DISTINCT FROM 'pending'
      OR NEW.verified_at IS NOT NULL
      OR NEW.verified_by IS NOT NULL
      OR NEW.change_requested
      OR NEW.credential_reset_required THEN
      RAISE EXCEPTION 'MT5_CREDENTIALS_REQUIRE_ADMIN_VERIFICATION';
    END IF;

    NEW.status := 'pending';
    NEW.verified_at := NULL;
    NEW.verified_by := NULL;
    NEW.rejection_reason := NULL;
    NEW.change_requested := false;
    NEW.change_requested_at := NULL;
    NEW.credential_reset_required := false;
    NEW.previous_mt5_login := NULL;
    NEW.previous_mt5_server := NULL;
    NEW.previous_investor_password_ciphertext := NULL;
    NEW.submitted_at := now();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id
    OR OLD.user_id IS DISTINCT FROM v_uid
    OR NEW.id IS DISTINCT FROM OLD.id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'MT5_CREDENTIALS_UPDATE_NOT_ALLOWED';
  END IF;

  -- A verified trader may request a controlled change without editing credentials.
  IF OLD.status = 'verified'
    AND NOT OLD.change_requested
    AND NOT OLD.credential_reset_required
    AND NEW.change_requested
    AND NEW.status IS NOT DISTINCT FROM OLD.status
    AND NEW.verified_at IS NOT DISTINCT FROM OLD.verified_at
    AND NEW.verified_by IS NOT DISTINCT FROM OLD.verified_by
    AND NEW.mt5_login IS NOT DISTINCT FROM OLD.mt5_login
    AND NEW.mt5_server IS NOT DISTINCT FROM OLD.mt5_server
    AND NEW.investor_password_ciphertext IS NOT DISTINCT FROM OLD.investor_password_ciphertext
    AND NEW.previous_mt5_login IS NOT DISTINCT FROM OLD.previous_mt5_login
    AND NEW.previous_mt5_server IS NOT DISTINCT FROM OLD.previous_mt5_server
    AND NEW.previous_investor_password_ciphertext IS NOT DISTINCT FROM OLD.previous_investor_password_ciphertext
    AND NEW.credential_reset_required IS NOT DISTINCT FROM OLD.credential_reset_required
    AND NEW.submitted_at IS NOT DISTINCT FROM OLD.submitted_at
    AND NEW.rejection_reason IS NULL
    AND NEW.change_requested_at IS NOT NULL THEN
    NEW.change_requested_at := now();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  -- A rejected, reset-required, or change-requested trader may resubmit credentials.
  IF NEW.status = 'pending'
    AND NEW.verified_at IS NULL
    AND NEW.verified_by IS NULL
    AND NOT NEW.change_requested
    AND NOT NEW.credential_reset_required
    AND (OLD.status = 'rejected' OR OLD.change_requested OR OLD.credential_reset_required)
    AND (
      NEW.mt5_login IS DISTINCT FROM OLD.mt5_login
      OR NEW.mt5_server IS DISTINCT FROM OLD.mt5_server
      OR NEW.investor_password_ciphertext IS DISTINCT FROM OLD.investor_password_ciphertext
    )
    AND NULLIF(BTRIM(NEW.mt5_login), '') IS NOT NULL
    AND NULLIF(BTRIM(NEW.mt5_server), '') IS NOT NULL
    AND NULLIF(BTRIM(NEW.investor_password_ciphertext), '') IS NOT NULL THEN
    IF OLD.status = 'verified' AND OLD.change_requested THEN
      NEW.previous_mt5_login := OLD.mt5_login;
      NEW.previous_mt5_server := OLD.mt5_server;
      NEW.previous_investor_password_ciphertext := OLD.investor_password_ciphertext;
      NEW.change_requested_at := OLD.change_requested_at;
    ELSE
      NEW.previous_mt5_login := NULL;
      NEW.previous_mt5_server := NULL;
      NEW.previous_investor_password_ciphertext := NULL;
      NEW.change_requested_at := NULL;
    END IF;
    NEW.status := 'pending';
    NEW.verified_at := NULL;
    NEW.verified_by := NULL;
    NEW.rejection_reason := NULL;
    NEW.change_requested := false;
    NEW.credential_reset_required := false;
    NEW.submitted_at := now();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'MT5_CREDENTIALS_UPDATE_NOT_ALLOWED';
END;
$function$


CREATE OR REPLACE FUNCTION public.zynth_has_role(p_user_id uuid, p_role_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND p_user_id <> auth.uid() THEN
    RETURN false;
  END IF;

  -- Privileged roles are valid only for active accounts and active role definitions.
  IF p_role_key IS DISTINCT FROM 'investor' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = p_user_id AND u.account_status = 'active'
    ) THEN
      RETURN false;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.zynth_roles r
      WHERE r.key = p_role_key AND r.is_active
    ) THEN
      RETURN false;
    END IF;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.zynth_user_roles ur
    JOIN public.zynth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = p_user_id
      AND r.key = p_role_key
      AND r.is_active
      AND ur.is_active
      AND (ur.expires_at IS NULL OR ur.expires_at > now())
  )
  OR EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = p_user_id
      AND (
        (p_role_key = 'investor' AND u.role::text = 'user')
        OR u.role::text = p_role_key
      )
  );
END;
$function$


CREATE OR REPLACE FUNCTION public.zynth_kyc_is_complete(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT COALESCE(auth.uid() = p_user_id, false)
    AND EXISTS (
      SELECT 1
      FROM public.zynth_kyc_profiles p
      WHERE p.user_id = p_user_id
        AND p.status = 'VERIFIED'
        AND (p.expires_at IS NULL OR p.expires_at > now())
    );
$function$


DROP POLICY IF EXISTS "Users can insert own investments" ON public.zynth_investments;
DROP POLICY IF EXISTS deposit_requests_insert_own ON public.deposit_requests;
DROP POLICY IF EXISTS zynth_reports_trader_insert ON public.zynth_daily_reports;

REVOKE ALL PRIVILEGES ON TABLE public.zynth_investments FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.zynth_investments FROM authenticated;
GRANT SELECT ON TABLE public.zynth_investments TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_investments TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.deposit_requests FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.deposit_requests FROM authenticated;
GRANT SELECT ON TABLE public.deposit_requests TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.deposit_requests TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.zynth_daily_reports FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.zynth_daily_reports FROM authenticated;
GRANT SELECT ON TABLE public.zynth_daily_reports TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_daily_reports TO service_role;

DROP TRIGGER IF EXISTS zynth_guard_active_account_financial_insert ON public.zynth_investments;
CREATE TRIGGER zynth_guard_active_account_financial_insert BEFORE INSERT ON public.zynth_investments
FOR EACH ROW EXECUTE FUNCTION public.zynth_guard_active_account_financial_insert();
DROP TRIGGER IF EXISTS zynth_guard_active_account_financial_insert ON public.deposit_requests;
CREATE TRIGGER zynth_guard_active_account_financial_insert BEFORE INSERT ON public.deposit_requests
FOR EACH ROW EXECUTE FUNCTION public.zynth_guard_active_account_financial_insert();
DROP TRIGGER IF EXISTS zynth_guard_active_account_financial_insert ON public.zynth_redemption_requests;
CREATE TRIGGER zynth_guard_active_account_financial_insert BEFORE INSERT ON public.zynth_redemption_requests
FOR EACH ROW EXECUTE FUNCTION public.zynth_guard_active_account_financial_insert();

DROP TRIGGER IF EXISTS zynth_guard_mt5_credentials_owner_write ON public.zynth_trader_mt5_credentials;
CREATE TRIGGER zynth_guard_mt5_credentials_owner_write BEFORE INSERT OR UPDATE ON public.zynth_trader_mt5_credentials
FOR EACH ROW EXECUTE FUNCTION public.zynth_guard_mt5_credentials_owner_write();

DROP POLICY IF EXISTS "trader mt5 own insert" ON public.zynth_trader_mt5_credentials;
CREATE POLICY "trader mt5 own insert" ON public.zynth_trader_mt5_credentials
FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()) AND public.zynth_has_role((SELECT auth.uid()), 'trader'));

DROP POLICY IF EXISTS mt5_update_owner_or_admin ON public.zynth_trader_mt5_credentials;
CREATE POLICY mt5_update_owner_or_admin ON public.zynth_trader_mt5_credentials
FOR UPDATE TO authenticated
USING (
  (user_id = (SELECT auth.uid()) AND public.zynth_has_role((SELECT auth.uid()), 'trader'))
  OR public.zynth_has_role((SELECT auth.uid()), 'admin')
)
WITH CHECK (
  (user_id = (SELECT auth.uid()) AND public.zynth_has_role((SELECT auth.uid()), 'trader'))
  OR public.zynth_has_role((SELECT auth.uid()), 'admin')
);

DROP POLICY IF EXISTS support_messages_update ON public.zynth_support_messages;
CREATE POLICY support_messages_update ON public.zynth_support_messages
FOR UPDATE TO authenticated
USING (private.is_active_admin())
WITH CHECK (private.is_active_admin());

DROP POLICY IF EXISTS admins_manage_admin_user_notes ON public.admin_user_notes;
CREATE POLICY admins_manage_admin_user_notes ON public.admin_user_notes
FOR ALL TO authenticated
USING (private.is_active_admin())
WITH CHECK (private.is_active_admin());

DROP POLICY IF EXISTS deposit_requests_admin_update ON public.deposit_requests;
CREATE POLICY deposit_requests_admin_update ON public.deposit_requests
FOR UPDATE TO authenticated
USING (private.is_active_admin())
WITH CHECK (private.is_active_admin());

DROP POLICY IF EXISTS deposit_requests_select ON public.deposit_requests;
CREATE POLICY deposit_requests_select ON public.deposit_requests
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR private.is_active_admin());

DROP POLICY IF EXISTS "Admins can view all redemptions" ON public.zynth_redemption_requests;
CREATE POLICY "Admins can view all redemptions" ON public.zynth_redemption_requests
FOR SELECT TO authenticated
USING (private.is_active_admin());

REVOKE ALL PRIVILEGES ON TABLE public.zynth_trader_mt5_credentials FROM PUBLIC, anon;
REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.zynth_trader_mt5_credentials FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.zynth_trader_mt5_credentials TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_trader_mt5_credentials TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.zynth_support_messages FROM PUBLIC, anon;
REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.zynth_support_messages FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.zynth_support_messages TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_support_messages TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.zynth_push_subscriptions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.zynth_push_subscriptions TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_push_subscriptions TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.zynth_notification_preferences FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.zynth_notification_preferences TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_notification_preferences TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.zynth_support_tickets FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.zynth_support_tickets TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_support_tickets TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.zynth_redemption_requests FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.zynth_redemption_requests TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.zynth_redemption_requests TO service_role;

REVOKE ALL PRIVILEGES ON TABLE public.admin_user_notes FROM PUBLIC, anon;
GRANT SELECT, INSERT ON TABLE public.admin_user_notes TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.admin_user_notes TO service_role;

REVOKE EXECUTE ON FUNCTION public.zynth_statement_insert_base64(uuid, text, date, date, jsonb, text, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zynth_statement_insert_base64(uuid, text, date, date, jsonb, text, text, uuid, text) TO service_role;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'zynth_push_subscriptions_endpoint_provider_allowlist'
      AND conrelid = 'public.zynth_push_subscriptions'::regclass
  ) THEN
    ALTER TABLE public.zynth_push_subscriptions
      ADD CONSTRAINT zynth_push_subscriptions_endpoint_provider_allowlist
      CHECK (
        endpoint ~* '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|web\.push\.apple\.com|push\.apple\.com|notify\.windows\.com|[a-z0-9-]+\.notify\.windows\.com)(/|[?#]|$)'
      );
  END IF;
END;
$constraint$;
