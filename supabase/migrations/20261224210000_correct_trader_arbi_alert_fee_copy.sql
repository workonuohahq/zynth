-- Keep alert copy consistent with the venue-specific fee model in the scanner.
-- The detailed fee assumption is also retained in notification metadata.
do $migration$
declare
  v_definition text;
  v_updated text;
begin
  select pg_get_functiondef('public.zynth_process_trader_arbi_alerts(text,jsonb,timestamptz)'::regprocedure)
    into v_definition;

  v_updated := replace(
    v_definition,
    'after assumed 0.10% fees per leg.',
    'after conservative indicative venue-specific fee estimates.'
  );

  if v_updated = v_definition then
    raise exception 'Expected legacy arbitrage fee copy was not found; refusing silent no-op';
  end if;

  execute v_updated;
end;
$migration$;
