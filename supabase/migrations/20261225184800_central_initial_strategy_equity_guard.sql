-- Central initial-equity safeguard for every investment funding route.
-- The first active position establishes opening reported equity only when no
-- report or settlement history exists. It never overwrites a live reported balance.
CREATE OR REPLACE FUNCTION private.zynth_seed_initial_strategy_equity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF NEW.status <> 'active' OR coalesce(NEW.current_value, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  PERFORM 1
  FROM public.zynth_strategies s
  WHERE s.id = NEW.strategy_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  UPDATE public.zynth_strategies s
  SET current_reported_balance = (
        SELECT coalesce(sum(i.current_value), 0)
        FROM public.zynth_investments i
        WHERE i.strategy_id = NEW.strategy_id
          AND i.status = 'active'
      ),
      updated_at = now()
  WHERE s.id = NEW.strategy_id
    AND coalesce(s.current_reported_balance, 0) <= 0
    AND NOT EXISTS (
      SELECT 1 FROM public.zynth_daily_reports r
      WHERE r.strategy_id = NEW.strategy_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.zynth_settlements st
      WHERE st.strategy_id = NEW.strategy_id
    );

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.zynth_seed_initial_strategy_equity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zynth_seed_initial_strategy_equity ON public.zynth_investments;
CREATE TRIGGER zynth_seed_initial_strategy_equity
AFTER INSERT OR UPDATE OF status, current_value
ON public.zynth_investments
FOR EACH ROW
EXECUTE FUNCTION private.zynth_seed_initial_strategy_equity();