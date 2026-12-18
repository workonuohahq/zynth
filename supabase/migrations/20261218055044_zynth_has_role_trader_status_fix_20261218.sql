CREATE OR REPLACE FUNCTION public.zynth_has_role(p_user_id uuid, p_role_key text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_has_role boolean;
BEGIN
  IF p_user_id IS NULL OR p_role_key IS NULL THEN RETURN false; END IF;
  IF auth.uid() IS NOT NULL AND p_user_id IS DISTINCT FROM auth.uid() THEN RETURN false; END IF;
  IF p_role_key IS DISTINCT FROM 'investor' THEN
    IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id=p_user_id AND u.account_status='active') THEN RETURN false; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.zynth_roles r WHERE r.key=p_role_key AND r.is_active) THEN RETURN false; END IF;
  END IF;
  SELECT
    EXISTS (
      SELECT 1 FROM public.zynth_user_roles ur
      JOIN public.zynth_roles r ON r.id=ur.role_id
      WHERE ur.user_id=p_user_id AND r.key=p_role_key AND r.is_active AND ur.is_active
        AND (ur.expires_at IS NULL OR ur.expires_at>pg_catalog.now())
    )
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id=p_user_id AND ((p_role_key='investor' AND u.role::text='user') OR u.role::text=p_role_key)
    )
  INTO v_has_role;
  IF NOT v_has_role THEN RETURN false; END IF;
  IF p_role_key='trader' AND EXISTS (
    SELECT 1 FROM public.zynth_trader_profiles tp WHERE tp.user_id=p_user_id AND tp.status<>'active'
  ) THEN RETURN false; END IF;
  RETURN true;
END;
$function$;
