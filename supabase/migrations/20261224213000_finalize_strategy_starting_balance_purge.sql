-- Finalize the strategy NAV migration after the new application is live.
-- The preceding migration retained these overloads and the legacy column only
-- to keep the old production application functional during rollout.

DROP FUNCTION IF EXISTS public.zynth_admin_set_strategy(uuid,uuid,text,text,uuid,numeric,numeric,numeric,text);
DROP FUNCTION IF EXISTS public.zynth_trader_create_strategy(uuid,text,text,numeric,numeric,numeric);
DROP FUNCTION IF EXISTS public.zynth_submit_daily_report(uuid,date,numeric,numeric,numeric,text,boolean,numeric,numeric);

ALTER TABLE public.zynth_strategies DROP COLUMN IF EXISTS starting_balance;
