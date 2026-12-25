-- Keep lock ordering consistent (user before strategy) when creating crypto
-- strategy funding requests, avoiding deadlocks with cash-funded position opens.
do $migration$
declare
  v_definition text;
  v_old text := ' if auth.uid() is null or auth.uid()<>p_user_id then raise exception ''AUTHORIZATION_REQUIRED''; end if;';
  v_new text := ' if auth.uid() is null or auth.uid()<>p_user_id then raise exception ''AUTHORIZATION_REQUIRED''; end if; perform 1 from public.users where id=p_user_id for update;';
begin
  select pg_get_functiondef('public.create_crypto_deposit_request(uuid,numeric,uuid,uuid)'::regprocedure)
    into v_definition;
  if position(v_old in v_definition)=0 then
    raise exception 'EXPECTED_CRYPTO_DEPOSIT_AUTH_GUARD_NOT_FOUND';
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$migration$;