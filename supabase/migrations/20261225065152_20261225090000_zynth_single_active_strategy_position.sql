-- ZYNTH position policy:
-- one active investment per user/strategy; top-ups modify that investment;
-- a new position is allowed only after full liquidation.
-- The partial unique index is the final concurrency-safe invariant.

create unique index if not exists zynth_one_active_position_per_user_strategy
  on public.zynth_investments (user_id, strategy_id)
  where status = 'active';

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
      where i.user_id = new.user_id
        and i.strategy_id = v_strategy_id
        and i.status = 'active'
    ) then
      raise exception 'ACTIVE_POSITION_EXISTS';
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function private.zynth_guard_strategy_deposit_request_position() from public, anon, authenticated;

drop trigger if exists zynth_guard_strategy_deposit_request_position on public.deposit_requests;
create trigger zynth_guard_strategy_deposit_request_position
before insert on public.deposit_requests
for each row execute function private.zynth_guard_strategy_deposit_request_position();

create or replace function public.zynth_create_investment(
  p_user_id uuid, p_strategy_id uuid, p_amount numeric
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  u public.users%rowtype;
  s public.zynth_strategies%rowtype;
  inv uuid;
  units numeric;
  enabled boolean;
  entry boolean;
  v_aum numeric;
  v_investor numeric;
  v_reserved numeric;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then raise exception 'AUTHORIZATION_REQUIRED'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;

  select investment_enabled, strategy_entry_enabled into enabled, entry
  from public.system_settings limit 1;
  if not coalesce(enabled, false) or not coalesce(entry, false) then raise exception 'INVESTMENTS_DISABLED'; end if;

  -- Serialize user-level opening and pending funding checks.
  select * into u from public.users where id = p_user_id for update;
  if not found then raise exception 'USER_NOT_FOUND'; end if;

  select * into s from public.zynth_strategies where id = p_strategy_id for update;
  if not found or s.status <> 'active' or coalesce(s.risk_frozen, false) then raise exception 'STRATEGY_UNAVAILABLE'; end if;

  if exists (
    select 1 from public.zynth_investments i
    where i.user_id = p_user_id and i.strategy_id = p_strategy_id and i.status = 'active'
  ) then raise exception 'ACTIVE_POSITION_EXISTS'; end if;

  if exists (
    select 1 from public.deposit_requests d
    where d.user_id = p_user_id and d.status = 'pending'
      and (
        d.user_note like '%INVESTMENT_STRATEGY=' || p_strategy_id::text
        or d.user_note like '%CRYPTO_INVESTMENT_STRATEGY=' || p_strategy_id::text
      )
  ) then raise exception 'STRATEGY_INVESTMENT_PENDING'; end if;

  if s.minimum_investment > 0 and p_amount < s.minimum_investment then raise exception 'BELOW_MINIMUM_INVESTMENT'; end if;
  if s.maximum_investment is not null and p_amount > s.maximum_investment then raise exception 'ABOVE_MAXIMUM_INVESTMENT'; end if;

  select coalesce(sum(i.current_value), 0),
         coalesce(sum(i.current_value) filter (where i.user_id = p_user_id), 0)
    into v_aum, v_investor
  from public.zynth_investments i
  where i.strategy_id = s.id and i.status = 'active';

  select coalesce(sum(d.amount), 0) into v_reserved
  from public.deposit_requests d
  where d.status = 'pending'
    and (
      d.user_note like 'INVESTMENT_STRATEGY=' || s.id::text
      or d.user_note like 'CRYPTO_INVESTMENT_STRATEGY=' || s.id::text
    );

  if s.maximum_capacity is not null and v_aum + v_reserved + p_amount > s.maximum_capacity then raise exception 'STRATEGY_CAPACITY_REACHED'; end if;
  if s.maximum_aum is not null and v_aum + p_amount > s.maximum_aum then raise exception 'STRATEGY_RISK_AUM_LIMIT'; end if;
  if s.maximum_investor_allocation is not null and v_investor + p_amount > s.maximum_investor_allocation then raise exception 'INVESTOR_ALLOCATION_LIMIT'; end if;
  if s.maximum_strategy_allocation_pct is not null
     and coalesce(s.maximum_aum, s.maximum_capacity) is not null
     and v_investor + p_amount > coalesce(s.maximum_aum, s.maximum_capacity) * s.maximum_strategy_allocation_pct / 100
  then raise exception 'STRATEGY_ALLOCATION_LIMIT'; end if;
  if u.main_wallet_balance < p_amount then raise exception 'INSUFFICIENT_AVAILABLE_BALANCE'; end if;

  units := p_amount / nullif(s.nav, 0);
  if units is null or units <= 0 then raise exception 'INVALID_STRATEGY_NAV'; end if;

  update public.users set main_wallet_balance = main_wallet_balance - p_amount, updated_at = now()
  where id = p_user_id;

  begin
    insert into public.zynth_investments(
      user_id, strategy_id, principal, principal_remaining, units, entry_nav, current_value, status
    ) values (p_user_id, p_strategy_id, p_amount, p_amount, units, s.nav, p_amount, 'active')
    returning id into inv;
  exception when unique_violation then
    raise exception 'ACTIVE_POSITION_EXISTS';
  end;

  update public.zynth_strategies set total_units = total_units + units, updated_at = now() where id = s.id;

  insert into public.zynth_investment_events(investment_id, user_id, strategy_id, event_type, amount, units, nav)
  values (inv, p_user_id, p_strategy_id, 'created', p_amount, units, s.nav);

  insert into public.transactions(user_id, type, amount, status, reference, metadata)
  values (
    p_user_id, 'investment', p_amount, 'completed',
    'ZYN-INV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
    jsonb_build_object('strategy_id', p_strategy_id, 'investment_id', inv, 'nav', s.nav, 'units', units)
  );

  return jsonb_build_object('investment_id', inv, 'amount', p_amount, 'units', units, 'nav', s.nav);
end;
$function$;