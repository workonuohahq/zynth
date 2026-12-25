-- Ensure a strategy's first automated report uses zero prior unrealised P&L
-- when no earlier confirmed report exists.
DO $migration$
DECLARE
  v_definition text;
  v_old text := $old$SELECT coalesce(unrealized_pnl,0) INTO v_prior_unrealized
        FROM public.zynth_daily_reports
        WHERE strategy_id=run.strategy_id AND status='confirmed' AND report_cycle_date<run.cycle_date
        ORDER BY report_cycle_date DESC LIMIT 1;$old$;
  v_new text := $new$SELECT coalesce((
          SELECT unrealized_pnl
          FROM public.zynth_daily_reports
          WHERE strategy_id=run.strategy_id AND status='confirmed' AND report_cycle_date<run.cycle_date
          ORDER BY report_cycle_date DESC LIMIT 1
        ),0) INTO v_prior_unrealized;$new$;
BEGIN
  v_definition := pg_get_functiondef('public.zynth_trade_scheduler_tick()'::regprocedure);
  IF position(v_old in v_definition)=0 THEN
    RAISE EXCEPTION 'EXPECTED_PRIOR_UNREALIZED_LOOKUP_NOT_FOUND';
  END IF;
  v_definition := replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END;
$migration$;