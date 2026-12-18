CREATE OR REPLACE FUNCTION private.zynth_guard_active_account_financial_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NOT NULL
    AND NEW.user_id IS DISTINCT FROM v_uid
    AND NOT public.zynth_has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'AUTHORIZATION_REQUIRED';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = NEW.user_id AND u.account_status = 'active'
  ) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.zynth_guard_mt5_credentials_owner_write()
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
$function$;

DROP TRIGGER IF EXISTS zynth_guard_active_account_financial_insert ON public.zynth_investments;
CREATE TRIGGER zynth_guard_active_account_financial_insert BEFORE INSERT ON public.zynth_investments
FOR EACH ROW EXECUTE FUNCTION private.zynth_guard_active_account_financial_insert();
DROP TRIGGER IF EXISTS zynth_guard_active_account_financial_insert ON public.deposit_requests;
CREATE TRIGGER zynth_guard_active_account_financial_insert BEFORE INSERT ON public.deposit_requests
FOR EACH ROW EXECUTE FUNCTION private.zynth_guard_active_account_financial_insert();
DROP TRIGGER IF EXISTS zynth_guard_active_account_financial_insert ON public.zynth_redemption_requests;
CREATE TRIGGER zynth_guard_active_account_financial_insert BEFORE INSERT ON public.zynth_redemption_requests
FOR EACH ROW EXECUTE FUNCTION private.zynth_guard_active_account_financial_insert();

DROP TRIGGER IF EXISTS zynth_guard_mt5_credentials_owner_write ON public.zynth_trader_mt5_credentials;
CREATE TRIGGER zynth_guard_mt5_credentials_owner_write BEFORE INSERT OR UPDATE ON public.zynth_trader_mt5_credentials
FOR EACH ROW EXECUTE FUNCTION private.zynth_guard_mt5_credentials_owner_write();

REVOKE EXECUTE ON FUNCTION private.zynth_guard_active_account_financial_insert() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.zynth_guard_active_account_financial_insert() TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION private.zynth_guard_mt5_credentials_owner_write() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.zynth_guard_mt5_credentials_owner_write() TO authenticated, service_role;

DROP FUNCTION public.zynth_guard_active_account_financial_insert();
DROP FUNCTION public.zynth_guard_mt5_credentials_owner_write();
