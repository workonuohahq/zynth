REVOKE SELECT ON TABLE public.zynth_nav_history FROM PUBLIC, anon, authenticated;
REVOKE SELECT (source_balance, source_equity, performance_fee, settlement_id)
ON TABLE public.zynth_nav_history FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, strategy_id, nav_date, previous_nav, nav, return_pct, settled_at)
ON TABLE public.zynth_nav_history TO authenticated;
