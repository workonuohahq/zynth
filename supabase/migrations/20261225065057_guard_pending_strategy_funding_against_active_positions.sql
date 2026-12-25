create or replace function private.zynth_guard_strategy_deposit_request_position()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_strategy_text text;
  v_strategy_id uuid;
begin
  v_strategy_text := coalesce(
    nullif(substring(coalesce(new.user_note, '') from 'INVESTMENT_STRATEGY=([0-9a-fA-F-]{36})'), ''),
    nullif(substring(coalesce(new.user_note, '') from 'CRYPTO_INVESTMENT_STRATEGY=([0-9a-fA-F-]{36})'), '')
  );
  if v_strategy_text is not null then
    v_strategy_id := v_strategy_text::uuid;
    perform 1 from public.users where id = new.user_id for update;
    if exists (
      select 1 from public.zynth_investments i
      where i.user_id = new.user_id and i.strategy_id = v_strategy_id and i.status = 'active'
    ) then raise exception 'ACTIVE_POSITION_EXISTS'; end if;
  end if;
  return new;
end;
$function$;
revoke all on function private.zynth_guard_strategy_deposit_request_position() from public, anon, authenticated;
drop trigger if exists zynth_guard_strategy_deposit_request_position on public.deposit_requests;
create trigger zynth_guard_strategy_deposit_request_position
before insert on public.deposit_requests
for each row execute function private.zynth_guard_strategy_deposit_request_position();