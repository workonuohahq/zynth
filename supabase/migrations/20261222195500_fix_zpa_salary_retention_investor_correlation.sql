-- Correct salary retention evaluation to check each acquisition's own investor.
-- The previous expression referenced the processor's outer loop record (a),
-- which could miscount retention or fail when no qualification row was processed.

do $$
declare
  v_definition text;
  v_old text := 'i.user_id=a.investor_id';
  v_new text := 'i.user_id=acq.investor_id';
  v_occurrences integer;
begin
  v_definition := pg_get_functiondef('public.zynth_process_zpa()'::regprocedure);
  v_occurrences := (
    length(v_definition) - length(replace(v_definition, v_old, ''))
  ) / length(v_old);

  if v_occurrences <> 1 then
    raise exception 'EXPECTED_ONE_LEGACY_RETENTION_REFERENCE_FOUND_%', v_occurrences;
  end if;

  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$$;
