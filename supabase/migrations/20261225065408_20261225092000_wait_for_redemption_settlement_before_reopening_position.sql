-- A position is not reopenable while its full exit is awaiting admin release.
-- Full redemption requests set the investment row to withdrawn immediately,
-- but rejection/cancellation can restore it. Block re-entry until the request
-- reaches released; serialize the request with new-position creation.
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

    if exists (
      select 1 from public.zynth_redemption_requests r
      where r.user_id = new.user_id
        and r.strategy_id = v_strategy_id
        and r.status in ('pending', 'approved', 'processing')
    ) then
      raise exception 'STRATEGY_EXIT_PENDING';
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
    select 1 from public.zynth_redemption_requests r
    where r.user_id = p_user_id
      and r.strategy_id = p_strategy_id
      and r.status in ('pending', 'approved', 'processing')
  ) then raise exception 'STRATEGY_EXIT_PENDING'; end if;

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

create or replace function public.zynth_request_redemption(p_user_id uuid, p_investment_id uuid, p_amount numeric)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  inv public.zynth_investments%rowtype;
  s public.zynth_strategies%rowtype;
  st public.system_settings%rowtype;
  gross numeric;
  units numeric;
  fee numeric;
  net numeric;
  ref text;
  rid uuid;
  principal_part numeric;
  remaining_units numeric;
  remaining_value numeric;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then raise exception 'AUTHORIZATION_REQUIRED'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;

  -- Serialize exits with new-position creation and pending funding requests.
  perform 1 from public.users where id = p_user_id for update;
  if not found then raise exception 'USER_NOT_FOUND'; end if;

  select * into st from public.system_settings where id='00000000-0000-0000-0000-000000000001';
  if not st.investment_enabled or not st.strategy_exit_enabled then raise exception 'REDEMPTIONS_DISABLED'; end if;
  if p_amount < st.exit_minimum_amount then raise exception 'BELOW_MINIMUM_REDEMPTION'; end if;

  select * into inv from public.zynth_investments
  where id=p_investment_id and user_id=p_user_id
  for update;
  if not found or inv.status <> 'active' then raise exception 'INVESTMENT_UNAVAILABLE'; end if;

  if exists (
    select 1 from public.zynth_redemption_requests r
    where r.investment_id=inv.id and r.status in ('pending','approved','processing')
  ) then raise exception 'REDEMPTION_PENDING'; end if;

  select * into s from public.zynth_strategies where id=inv.strategy_id for update;
  if not found or s.status not in ('active','paused') then raise exception 'STRATEGY_UNAVAILABLE'; end if;

  gross := round(inv.current_value,2);
  if s.minimum_liquidity_reserve is not null
     and coalesce(s.current_reported_balance,0)-p_amount < s.minimum_liquidity_reserve
  then raise exception 'STRATEGY_LIQUIDITY_RESERVE_REQUIRED'; end if;
  if p_amount > gross then raise exception 'INSUFFICIENT_INVESTMENT_VALUE'; end if;
  if not st.exit_allow_partial and p_amount < gross then raise exception 'FULL_REDEMPTION_ONLY'; end if;
  if p_amount >= gross then p_amount := gross; end if;

  units := round(p_amount / nullif(s.nav,0),12);
  if units <= 0 or units > inv.units then raise exception 'INVALID_REDEMPTION_UNITS'; end if;

  fee := round(p_amount * st.exit_fee_pct / 100,2);
  net := round(p_amount-fee,2);
  ref := 'ZYN-RED-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  principal_part := round(inv.principal_remaining * (units/nullif(inv.units,0)),8);
  remaining_units := round(inv.units-units,12);
  remaining_value := round(inv.current_value-p_amount,8);

  insert into public.zynth_redemption_requests(
    user_id,investment_id,strategy_id,reference,requested_amount,requested_units,nav,
    gross_amount,fee_pct,fee_amount,net_amount,release_at,metadata
  ) values (
    p_user_id,inv.id,inv.strategy_id,ref,p_amount,units,s.nav,
    p_amount,st.exit_fee_pct,fee,net,NULL,
    jsonb_build_object('valuation_basis','latest_confirmed_nav','principal_redeemed',principal_part,'approval_model','admin_approval')
  ) returning id into rid;

  update public.zynth_investments
    set principal_remaining=greatest(0,principal_remaining-principal_part),
        units=remaining_units,current_value=remaining_value,
        status=case when remaining_units<=0.000000000001 then 'withdrawn' else 'active' end,
        updated_at=now()
    where id=inv.id;

  update public.zynth_strategies
    set total_units=greatest(0,total_units-units),updated_at=now()
    where id=s.id;

  insert into public.zynth_investment_events(investment_id,user_id,strategy_id,event_type,amount,units,nav,metadata)
    values(inv.id,p_user_id,inv.strategy_id,'redeemed',p_amount,units,s.nav,
      jsonb_build_object('gross',p_amount,'fee',fee,'net',net,'reference',ref,'principal_redeemed',principal_part,'approval_model','admin_approval'));

  insert into public.transactions(user_id,type,amount,status,reference,metadata)
    values(p_user_id,'investment_redemption',p_amount,'pending',ref,
      jsonb_build_object('source','investment_redemption','redemption_id',rid,'investment_id',inv.id,'strategy_id',inv.strategy_id,'nav',s.nav,'units',units,'fee',fee,'net',net));

  insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
    values(auth.uid(),'investment.redemption_requested','zynth_redemption',rid,
      jsonb_build_object('investment_id',inv.id,'strategy_id',inv.strategy_id,'gross',p_amount,'fee',fee,'net',net,'units',units,'nav',s.nav,'approval_model','admin_approval'));

  insert into public.notifications(user_id,title,body,type,metadata)
    values(p_user_id,'Redemption requested',
      'Your redemption request for ₦'||to_char(p_amount,'FM999G999G999G990D00')||
      ' was recorded at confirmed NAV ₦'||to_char(s.nav,'FM999G999G999G990D00')||
      '. The net proceeds of ₦'||to_char(net,'FM999G999G999G990D00')||
      ' will become available after administrator approval.',
      'investment',jsonb_build_object('redemption_id',rid,'gross',p_amount,'fee',fee,'net',net));

  return jsonb_build_object('ok',true,'redemption_id',rid,'reference',ref,'gross_amount',p_amount,
    'fee_amount',fee,'net_amount',net,'nav',s.nav,'units',units,'release_at',NULL,'status','pending');
exception when unique_violation then
  raise exception 'REDEMPTION_PENDING';
end;
$function$;