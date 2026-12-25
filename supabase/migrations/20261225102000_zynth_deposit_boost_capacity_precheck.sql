-- Prevent promotional bonuses from creating requests that cannot fit strategy limits.
-- All code-bearing paths lock the campaign before locking user/investment/strategy
-- rows, keeping a consistent lock order under concurrent top-ups and allocations.
create or replace function private.zynth_deposit_boost_capacity_check(
 p_strategy_id uuid,p_deposit_request_id uuid,p_bonus_amount numeric
) returns void
language plpgsql security definer set search_path=public,private,pg_temp as $$
declare s public.zynth_strategies%rowtype; v_aum numeric; v_reserved numeric; v_current numeric;
begin
 if p_bonus_amount is null or p_bonus_amount<=0 then return; end if;
 select * into s from public.zynth_strategies where id=p_strategy_id for update;
 if not found or s.status<>'active' then raise exception 'STRATEGY_UNAVAILABLE'; end if;
 if s.maximum_capacity is null then return; end if;
 select coalesce(sum(i.units*s.nav),0) into v_aum
 from public.zynth_investments i where i.strategy_id=s.id and i.status='active';
 select coalesce(sum(d.amount),0) into v_reserved
 from public.deposit_requests d
 join public.transactions tx on tx.reference=d.reference and tx.type='deposit'
 where d.status='pending' and d.id<>p_deposit_request_id
 and (
  tx.metadata->>'strategy_id'=s.id::text
  or (
   nullif(tx.metadata->>'investment_id','') is not null
   and exists(
    select 1 from public.zynth_investments i
    where i.id=(tx.metadata->>'investment_id')::uuid and i.strategy_id=s.id
   )
  )
 );
 select amount into v_current from public.deposit_requests where id=p_deposit_request_id and status='pending' for update;
 if not found then raise exception 'DEPOSIT_REQUEST_NOT_PENDING'; end if;
 if v_aum+v_reserved+v_current+p_bonus_amount>s.maximum_capacity then
  raise exception 'STRATEGY_CAPACITY_REACHED';
 end if;
end $$;
revoke all on function private.zynth_deposit_boost_capacity_check(uuid,uuid,numeric) from public,anon,authenticated;

create or replace function public.create_deposit_request_with_boost(
 p_user_id uuid,p_amount numeric,p_method text,p_strategy_id uuid,p_bonus_code text
) returns public.deposit_requests
language plpgsql security definer set search_path=public,pg_temp as $$
declare d public.deposit_requests; c public.deposit_boost_campaigns; b numeric; s public.zynth_strategies%rowtype;
begin
 if auth.uid() is null or auth.uid()<>p_user_id then raise exception 'AUTHORIZATION_REQUIRED'; end if;
 if nullif(trim(p_bonus_code),'') is null then
  return public.create_deposit_request(p_user_id,p_amount,p_method,null,null,p_strategy_id);
 end if;
 select * into c from public.deposit_boost_campaigns where code=upper(trim(p_bonus_code)) and enabled=true for update;
 if not found or (c.starts_at is not null and now()<c.starts_at) or (c.ends_at is not null and now()>c.ends_at) then raise exception 'BOOST_CODE_INVALID_OR_EXPIRED'; end if;
 if p_amount<c.min_deposit then raise exception 'BOOST_MINIMUM_NOT_MET'; end if;
 if c.eligibility='topup' then raise exception 'BOOST_NOT_ELIGIBLE'; end if;
 if c.max_redemptions is not null and (select count(*) from public.deposit_boost_redemptions r join public.deposit_requests dr on dr.id=r.deposit_request_id where r.campaign_id=c.id and dr.status in ('pending','confirmed'))>=c.max_redemptions then raise exception 'BOOST_LIMIT_REACHED'; end if;
 if (select count(*) from public.deposit_boost_redemptions r join public.deposit_requests dr on dr.id=r.deposit_request_id where r.campaign_id=c.id and r.user_id=p_user_id and dr.status in ('pending','confirmed'))>=c.per_user_limit then raise exception 'BOOST_ALREADY_USED'; end if;
 d:=public.create_deposit_request(p_user_id,p_amount,p_method,null,null,p_strategy_id);
 b:=round(p_amount*c.bonus_pct/100,2); if c.max_bonus is not null then b:=least(b,c.max_bonus); end if;
 if p_strategy_id is not null then
  select * into s from public.zynth_strategies where id=p_strategy_id for update;
  if not found or s.status<>'active' then raise exception 'STRATEGY_UNAVAILABLE'; end if;
  if s.maximum_investment is not null and p_amount+b>s.maximum_investment then raise exception 'BOOST_EXCEEDS_STRATEGY_MAXIMUM'; end if;
  perform private.zynth_deposit_boost_capacity_check(s.id,d.id,b);
 end if;
 update public.deposit_requests set deposit_boost_campaign_id=c.id,deposit_boost_code=c.code,deposit_boost_pct=c.bonus_pct,deposit_boost_amount=b where id=d.id returning * into d;
 insert into public.deposit_boost_redemptions(campaign_id,deposit_request_id,user_id,bonus_amount) values(c.id,d.id,p_user_id,b);
 return d;
end $$;

create or replace function public.create_topup_deposit_request_with_boost(
 p_user_id uuid,p_investment_id uuid,p_amount numeric,p_method text,p_bonus_code text
) returns public.deposit_requests
language plpgsql security definer set search_path=public,pg_temp as $$
declare d public.deposit_requests; c public.deposit_boost_campaigns; b numeric; inv public.zynth_investments%rowtype; s public.zynth_strategies%rowtype;
begin
 if auth.uid() is null or auth.uid()<>p_user_id then raise exception 'AUTHORIZATION_REQUIRED'; end if;
 if nullif(trim(p_bonus_code),'') is null then
  return public.create_topup_deposit_request(p_user_id,p_investment_id,p_amount,p_method);
 end if;
 select * into c from public.deposit_boost_campaigns where code=upper(trim(p_bonus_code)) and enabled=true for update;
 if not found or (c.starts_at is not null and now()<c.starts_at) or (c.ends_at is not null and now()>c.ends_at) then raise exception 'BOOST_CODE_INVALID_OR_EXPIRED'; end if;
 if p_amount<c.min_deposit then raise exception 'BOOST_MINIMUM_NOT_MET'; end if;
 if c.eligibility='new' then raise exception 'BOOST_NOT_ELIGIBLE'; end if;
 if c.max_redemptions is not null and (select count(*) from public.deposit_boost_redemptions r join public.deposit_requests dr on dr.id=r.deposit_request_id where r.campaign_id=c.id and dr.status in ('pending','confirmed'))>=c.max_redemptions then raise exception 'BOOST_LIMIT_REACHED'; end if;
 if (select count(*) from public.deposit_boost_redemptions r join public.deposit_requests dr on dr.id=r.deposit_request_id where r.campaign_id=c.id and r.user_id=p_user_id and dr.status in ('pending','confirmed'))>=c.per_user_limit then raise exception 'BOOST_ALREADY_USED'; end if;
 d:=public.create_topup_deposit_request(p_user_id,p_investment_id,p_amount,p_method);
 b:=round(p_amount*c.bonus_pct/100,2); if c.max_bonus is not null then b:=least(b,c.max_bonus); end if;
 select * into inv from public.zynth_investments where id=p_investment_id and user_id=p_user_id for update;
 if not found then raise exception 'INVESTMENT_UNAVAILABLE'; end if;
 select * into s from public.zynth_strategies where id=inv.strategy_id for update;
 if not found or s.status<>'active' then raise exception 'STRATEGY_UNAVAILABLE'; end if;
 if s.maximum_investment is not null and inv.principal_remaining+p_amount+b>s.maximum_investment then raise exception 'BOOST_EXCEEDS_STRATEGY_MAXIMUM'; end if;
 perform private.zynth_deposit_boost_capacity_check(s.id,d.id,b);
 update public.deposit_requests set deposit_boost_campaign_id=c.id,deposit_boost_code=c.code,deposit_boost_pct=c.bonus_pct,deposit_boost_amount=b where id=d.id returning * into d;
 insert into public.deposit_boost_redemptions(campaign_id,deposit_request_id,user_id,bonus_amount) values(c.id,d.id,p_user_id,b);
 return d;
end $$;

create or replace function public.create_crypto_deposit_request_with_boost(
 p_user_id uuid,p_amount numeric,p_strategy_id uuid,p_investment_id uuid,p_bonus_code text
) returns public.deposit_requests
language plpgsql security definer set search_path=public,pg_temp as $$
declare d public.deposit_requests; c public.deposit_boost_campaigns; b numeric; is_topup boolean:=p_investment_id is not null; inv public.zynth_investments%rowtype; s public.zynth_strategies%rowtype;
begin
 if auth.uid() is null or auth.uid()<>p_user_id then raise exception 'AUTHORIZATION_REQUIRED'; end if;
 if nullif(trim(p_bonus_code),'') is null then
  return public.create_crypto_deposit_request(p_user_id,p_amount,p_strategy_id,p_investment_id);
 end if;
 select * into c from public.deposit_boost_campaigns where code=upper(trim(p_bonus_code)) and enabled=true for update;
 if not found or (c.starts_at is not null and now()<c.starts_at) or (c.ends_at is not null and now()>c.ends_at) then raise exception 'BOOST_CODE_INVALID_OR_EXPIRED'; end if;
 if p_amount<c.min_deposit then raise exception 'BOOST_MINIMUM_NOT_MET'; end if;
 if (c.eligibility='new' and is_topup) or (c.eligibility='topup' and not is_topup) then raise exception 'BOOST_NOT_ELIGIBLE'; end if;
 if c.max_redemptions is not null and (select count(*) from public.deposit_boost_redemptions r join public.deposit_requests dr on dr.id=r.deposit_request_id where r.campaign_id=c.id and dr.status in ('pending','confirmed'))>=c.max_redemptions then raise exception 'BOOST_LIMIT_REACHED'; end if;
 if (select count(*) from public.deposit_boost_redemptions r join public.deposit_requests dr on dr.id=r.deposit_request_id where r.campaign_id=c.id and r.user_id=p_user_id and dr.status in ('pending','confirmed'))>=c.per_user_limit then raise exception 'BOOST_ALREADY_USED'; end if;
 d:=public.create_crypto_deposit_request(p_user_id,p_amount,p_strategy_id,p_investment_id);
 b:=round(p_amount*c.bonus_pct/100,2); if c.max_bonus is not null then b:=least(b,c.max_bonus); end if;
 if is_topup then
  select * into inv from public.zynth_investments where id=p_investment_id and user_id=p_user_id for update;
  if not found then raise exception 'INVESTMENT_UNAVAILABLE'; end if;
  select * into s from public.zynth_strategies where id=inv.strategy_id for update;
  if not found or s.status<>'active' then raise exception 'STRATEGY_UNAVAILABLE'; end if;
  if s.maximum_investment is not null and inv.principal_remaining+p_amount+b>s.maximum_investment then raise exception 'BOOST_EXCEEDS_STRATEGY_MAXIMUM'; end if;
 else
  select * into s from public.zynth_strategies where id=p_strategy_id for update;
  if not found or s.status<>'active' then raise exception 'STRATEGY_UNAVAILABLE'; end if;
  if s.maximum_investment is not null and p_amount+b>s.maximum_investment then raise exception 'BOOST_EXCEEDS_STRATEGY_MAXIMUM'; end if;
 end if;
 perform private.zynth_deposit_boost_capacity_check(s.id,d.id,b);
 update public.deposit_requests set deposit_boost_campaign_id=c.id,deposit_boost_code=c.code,deposit_boost_pct=c.bonus_pct,deposit_boost_amount=b where id=d.id returning * into d;
 insert into public.deposit_boost_redemptions(campaign_id,deposit_request_id,user_id,bonus_amount) values(c.id,d.id,p_user_id,b);
 return d;
end $$;

revoke all on function public.create_deposit_request_with_boost(uuid,numeric,text,uuid,text) from public, anon;
grant execute on function public.create_deposit_request_with_boost(uuid,numeric,text,uuid,text) to authenticated;
revoke all on function public.create_topup_deposit_request_with_boost(uuid,uuid,numeric,text,text) from public, anon;
grant execute on function public.create_topup_deposit_request_with_boost(uuid,uuid,numeric,text,text) to authenticated;
revoke all on function public.create_crypto_deposit_request_with_boost(uuid,numeric,uuid,uuid,text) from public, anon;
grant execute on function public.create_crypto_deposit_request_with_boost(uuid,numeric,uuid,uuid,text) to authenticated;
