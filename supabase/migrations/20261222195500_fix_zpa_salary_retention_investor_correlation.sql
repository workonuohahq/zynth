-- Correct salary retention evaluation to check each acquisition's own investor.
-- Keep the first-investment qualification identity check unchanged; only the
-- salary retention subquery is correlated to the acquisition row.
do $$
declare
  v_definition text;
  v_old text := 'where i.user_id=a.investor_id' || chr(10) || '          and coalesce(i.invested_at,i.created_at)<c.ends_at';
  v_new text := 'where i.user_id=acq.investor_id' || chr(10) || '          and coalesce(i.invested_at,i.created_at)<c.ends_at';
  v_occurrences integer;
begin
  v_definition := pg_get_functiondef('public.zynth_process_zpa()'::regprocedure);
  v_occurrences := (
    length(v_definition) - length(replace(v_definition, v_old, ''))
  ) / length(v_old);
  if v_occurrences <> 1 then
    raise exception 'EXPECTED_ONE_RETENTION_QUERY_FOUND_%', v_occurrences;
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$$;
