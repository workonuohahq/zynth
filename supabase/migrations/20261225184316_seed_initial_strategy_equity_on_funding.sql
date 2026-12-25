-- Seed the strategy's opening equity from active investor positions exactly once.
-- Do not overwrite a reported/settled balance: subsequent capital flows belong in report flows.
CREATE OR REPLACE FUNCTION public.zynth_create_investment(p_user_id uuid, p_strategy_id uuid, p_amount numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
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
    where r.user_id = p_user_id and r.strategy_id = p_strategy_id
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
      d.user_note like '%INVESTMENT_STRATEGY=' || s.id::text
      or d.user_note like '%CRYPTO_INVESTMENT_STRATEGY=' || s.id::text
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

  -- The first funding establishes initial strategy equity. Later flows must not
  -- rewrite the last reported closing balance.
  if coalesce(s.current_reported_balance, 0) <= 0
     and not exists (select 1 from public.zynth_daily_reports where strategy_id = s.id)
     and not exists (select 1 from public.zynth_settlements where strategy_id = s.id) then
    update public.zynth_strategies
    set current_reported_balance = (
      select coalesce(sum(i.current_value), 0)
      from public.zynth_investments i
      where i.strategy_id = s.id and i.status = 'active'
    ), updated_at = now()
    where id = s.id and coalesce(current_reported_balance, 0) <= 0;
  end if;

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

CREATE OR REPLACE FUNCTION public.zynth_create_topup(p_user_id uuid, p_investment_id uuid, p_amount numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  u public.users%rowtype;
  inv public.zynth_investments%rowtype;
  s public.zynth_strategies%rowtype;
  st public.system_settings%rowtype;
  units numeric;
  new_units numeric;
  new_principal numeric;
  v_aum numeric;
  v_investor numeric;
  v_reserved numeric;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then raise exception 'AUTHORIZATION_REQUIRED'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  select * into st from public.system_settings where id='00000000-0000-0000-0000-000000000001';
  if not st.investment_enabled or not st.strategy_entry_enabled or not st.topup_enabled then raise exception 'TOPUPS_DISABLED'; end if;
  if p_amount < st.topup_min_amount then raise exception 'BELOW_MINIMUM_TOPUP'; end if;
  select * into u from public.users where id=p_user_id for update;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  if u.account_status in ('restricted','suspended','deactivated') then raise exception 'ACCOUNT_RESTRICTED'; end if;
  if u.main_wallet_balance < p_amount then raise exception 'INSUFFICIENT_AVAILABLE_BALANCE'; end if;
  select * into inv from public.zynth_investments where id=p_investment_id and user_id=p_user_id for update;
  if not found or inv.status <> 'active' then raise exception 'INVESTMENT_UNAVAILABLE'; end if;
  if exists(select 1 from public.zynth_redemption_requests r where r.investment_id=inv.id and r.status in ('pending','approved','processing')) then raise exception 'REDEMPTION_PENDING'; end if;
  select * into s from public.zynth_strategies where id=inv.strategy_id for update;
  if not found or s.status <> 'active' or coalesce(s.risk_frozen,false) then raise exception 'STRATEGY_UNAVAILABLE'; end if;
  if s.maximum_investment is not null and inv.principal_remaining+p_amount>s.maximum_investment then raise exception 'ABOVE_MAXIMUM_INVESTMENT'; end if;
  select coalesce(sum(i.current_value),0),coalesce(sum(i.current_value) filter(where i.user_id=p_user_id),0)
    into v_aum,v_investor
  from public.zynth_investments i where i.strategy_id=s.id and i.status='active';
  select coalesce(sum(d.amount),0) into v_reserved from public.deposit_requests d
  where d.status='pending' and (d.user_note like 'INVESTMENT_TOPUP='||s.id::text or d.user_note like 'CRYPTO_INVESTMENT_TOPUP='||s.id::text);
  if s.maximum_capacity is not null and v_aum+v_reserved+p_amount>s.maximum_capacity then raise exception 'STRATEGY_CAPACITY_REACHED'; end if;
  if s.maximum_aum is not null and v_aum+p_amount>s.maximum_aum then raise exception 'STRATEGY_RISK_AUM_LIMIT'; end if;
  if s.maximum_investor_allocation is not null and v_investor+p_amount>s.maximum_investor_allocation then raise exception 'INVESTOR_ALLOCATION_LIMIT'; end if;
  if s.maximum_strategy_allocation_pct is not null and coalesce(s.maximum_aum,s.maximum_capacity) is not null and v_investor+p_amount>coalesce(s.maximum_aum,s.maximum_capacity)*s.maximum_strategy_allocation_pct/100 then raise exception 'STRATEGY_ALLOCATION_LIMIT'; end if;
  units:=p_amount/nullif(s.nav,0);
  if units is null or units<=0 then raise exception 'INVALID_STRATEGY_NAV'; end if;
  new_units:=inv.units+units;
  new_principal:=inv.principal+p_amount;
  update public.users set main_wallet_balance=main_wallet_balance-p_amount,updated_at=now() where id=p_user_id;
  update public.zynth_investments set principal=new_principal,principal_remaining=principal_remaining+p_amount,units=new_units,entry_nav=new_principal/nullif(new_units,0),current_value=current_value+p_amount,updated_at=now() where id=inv.id;
  update public.zynth_strategies set total_units=total_units+units,updated_at=now() where id=s.id;

  if coalesce(s.current_reported_balance,0)<=0
     and not exists(select 1 from public.zynth_daily_reports where strategy_id=s.id)
     and not exists(select 1 from public.zynth_settlements where strategy_id=s.id) then
    update public.zynth_strategies
    set current_reported_balance=(
      select coalesce(sum(i.current_value),0) from public.zynth_investments i
      where i.strategy_id=s.id and i.status='active'
    ),updated_at=now()
    where id=s.id and coalesce(current_reported_balance,0)<=0;
  end if;

  insert into public.zynth_investment_events(investment_id,user_id,strategy_id,event_type,amount,units,nav,metadata)
  values(inv.id,p_user_id,inv.strategy_id,'adjusted',p_amount,units,s.nav,jsonb_build_object('action','topup','previous_units',inv.units,'previous_principal',inv.principal));
  insert into public.transactions(user_id,type,amount,status,reference,metadata)
  values(p_user_id,'investment',p_amount,'completed','ZYN-TOP-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),jsonb_build_object('source','investment_topup','investment_id',inv.id,'strategy_id',inv.strategy_id,'nav',s.nav,'units',units));
  insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
  values(auth.uid(),'investment.topup','zynth_investment',inv.id,jsonb_build_object('amount',p_amount,'units',units,'nav',s.nav));
  insert into public.notifications(user_id,title,body,type,metadata)
  values(p_user_id,'Investment topped up','₦'||to_char(p_amount,'FM999G999G999D00')||' has been added to your '||s.name||' at NAV ₦'||to_char(s.nav,'FM999G999G999G990D00')||'.','investment',jsonb_build_object('investment_id',inv.id,'amount',p_amount,'units_added',units,'nav',s.nav));
  return jsonb_build_object('ok',true,'investment_id',inv.id,'strategy_id',inv.strategy_id,'amount',p_amount,'units_added',units,'nav',s.nav);
end;
$function$;
