CREATE OR REPLACE FUNCTION public.zynth_validate_registration_bridge()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  headers_raw text := current_setting('request.headers', true);
  provided text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RETURN false;
  END IF;

  provided := CASE WHEN headers_raw IS NULL OR headers_raw='' THEN NULL
                   ELSE headers_raw::json->>'x-zynth-registration-secret' END;

  RETURN provided IS NOT NULL AND EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name='zynth_registration_bridge_secret'
      AND decrypted_secret=provided
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.zynth_validate_registration_bridge() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zynth_validate_registration_bridge() TO service_role;
