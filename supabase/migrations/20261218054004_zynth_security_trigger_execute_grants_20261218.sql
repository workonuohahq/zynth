-- Restrict direct execution of trigger-only functions.
-- Authenticated execution is retained for trigger invocation; anonymous/public execution is removed.
REVOKE EXECUTE ON FUNCTION public.zynth_guard_active_account_financial_insert() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.zynth_guard_active_account_financial_insert() TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.zynth_guard_mt5_credentials_owner_write() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.zynth_guard_mt5_credentials_owner_write() TO authenticated, service_role;
