-- ZYNTH Deposit Boost: campaign configuration, immutable deposit snapshots and atomic award.
create table if not exists public.deposit_boost_campaigns (
 id uuid primary key default gen_random_uuid(),
 name text not null,
 code text not null unique,
 bonus_pct numeric(7,3) not null check (bonus_pct > 0 and bonus_pct <= 100),
 min_deposit numeric(18,2) not null default 0 check (min_deposit >= 0),
 max_bonus numeric(18,2),
 max_redemptions integer,
 per_user_limit integer not null default 1 check (per_user_limit > 0),
 eligibility text not null default 'all' check (eligibility in ('all','new','topup')),
 starts_at timestamptz,
 ends_at timestamptz,
 enabled boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 check (max_bonus is null or max_bonus > 0),
 check (max_redemptions is null or max_redemptions > 0),
 check (ends_at is null or starts_at is null or ends_at > starts_at)
);
alter table public.deposit_requests add column if not exists deposit_boost_campaign_id uuid references public.deposit_boost_campaigns(id);
alter table public.deposit_requests add column if not exists deposit_boost_code text;
alter table public.deposit_requests add column if not exists deposit_boost_pct numeric(7,3) not null default 0;
alter table public.deposit_requests add column if not exists deposit_boost_amount numeric(18,2) not null default 0;
alter table public.deposit_requests add column if not exists deposit_boost_applied_at timestamptz;

create table if not exists public.deposit_boost_redemptions (
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references public.deposit_boost_campaigns(id),
 deposit_request_id uuid not null unique references public.deposit_requests(id),
 user_id uuid not null references auth.users(id),
 bonus_amount numeric(18,2) not null check (bonus_amount > 0),
 created_at timestamptz not null default now()
);
create index if not exists deposit_boost_redemptions_campaign_user_idx on public.deposit_boost_redemptions(campaign_id,user_id);
alter table public.deposit_boost_campaigns enable row level security;
alter table public.deposit_boost_redemptions enable row level security;
revoke all on public.deposit_boost_campaigns from anon, authenticated;
revoke all on public.deposit_boost_redemptions from anon, authenticated;

create or replace function public.admin_save_deposit_boost_campaign(
 p_admin_user_id uuid, p_id uuid, p_name text, p_code text, p_bonus_pct numeric,
 p_min_deposit numeric, p_max_bonus numeric, p_max_redemptions integer,
 p_per_user_limit integer, p_eligibility text, p_starts_at timestamptz,
 p_ends_at timestamptz, p_enabled boolean
) returns public.deposit_boost_campaigns
language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.deposit_boost_campaigns;
begin
 if auth.uid() is null or auth.uid()<>p_admin_user_id or not public.zynth_has_role(auth.uid(),'admin') then raise exception 'ADMIN_AUTHORIZATION_REQUIRED'; end if;
 if nullif(trim(p_name),'') is null or upper(trim(p_code)) !~ '^[A-Z0-9_-]{3,32}$'
 or p_bonus_pct<=0 or p_bonus_pct>100 or p_min_deposit<0 or (p_max_bonus is not null and p_max_bonus<=0)
 or (p_max_redemptions is not null and p_max_redemptions<=0) or p_per_user_limit<=0
 or p_eligibility not in ('all','new','topup') or (p_starts_at is not null and p_ends_at is not null and p_ends_at<=p_starts_at)
 then raise exception 'INVALID_CAMPAIGN_SETTINGS'; end if;
 if p_id is null then
  insert into public.deposit_boost_campaigns(name,code,bonus_pct,min_deposit,max_bonus,max_redemptions,per_user_limit,eligibility,starts_at,ends_at,enabled,created_by)
  values(trim(p_name),upper(trim(p_code)),p_bonus_pct,p_min_deposit,p_max_bonus,p_max_redemptions,p_per_user_limit,p_eligibility,p_starts_at,p_ends_at,p_enabled,auth.uid()) returning * into c;
 else
  update public.deposit_boost_campaigns set name=trim(p_name),code=upper(trim(p_code)),bonus_pct=p_bonus_pct,min_deposit=p_min_deposit,max_bonus=p_max_bonus,max_redemptions=p_max_redemptions,per_user_limit=p_per_user_limit,eligibility=p_eligibility,starts_at=p_starts_at,ends_at=p_ends_at,enabled=p_enabled,updated_at=now() where id=p_id returning * into c;
  if not found then raise exception 'CAMPAIGN_NOT_FOUND'; end if;
 end if;
 insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
 values(auth.uid(),'deposit_boost.campaign_saved','deposit_boost_campaign',c.id,jsonb_build_object('code',c.code,'bonus_pct',c.bonus_pct,'enabled',c.enabled));
 return c;
end $$;

create or replace function public.create_deposit_request_with_boost(
 p_user_id uuid,p_amount numeric,p_method text,p_strategy_id uuid,p_bonus_code text
) returns public.deposit_requests
language plpgsql security definer set search_path=public,pg_temp as $$
declare d public.deposit_requests; c public.deposit_boost_campaigns; b numeric; is_topup boolean:=false;
begin
 if auth.uid() is null or auth.uid()<>p_user_id then raise exception 'AUTHORIZATION_REQUIRED'; end if;
 d:=public.create_deposit_request(p_user_id,p_amount,p_method,null,null,p_strategy_id);
 if nullif(trim(p_bonus_code),'') is null then return d; end if;
 select * into c from public.deposit_boost_campaigns where code=upper(trim(p_bonus_code)) and enabled=true for update;
 if not found or (c.starts_at is not null and now()<c.starts_at) or (c.ends_at is not null and now()>c.ends_at) then raise exception 'BOOST_CODE_INVALID_OR_EXPIRED'; end if;
 if p_amount<c.min_deposit then raise exception 'BOOST_MINIMUM_NOT_MET'; end if;
 if c.eligibility='topup' then raise exception 'BOOST_NOT_ELIGIBLE'; end if;
 if c.max_redemptions is not null and (select count(*) from public.deposit_boost_redemptions r join public.deposit_requests dr on dr.id=r.deposit_request_id where r.campaign_id=c.id and dr.status in ('pending','confirmed'))>=c.max_redemptions then raise exception 'BOOST_LIMIT_REACHED'; end if;
 if (select count(*) from public.deposit_boost_redemptions r join public.deposit_requests dr on dr.id=r.deposit_request_id where r.campaign_id=c.id and r.user_id=p_user_id and dr.status in ('pending','confirmed'))>=c.per_user_limit then raise exception 'BOOST_ALREADY_USED'; end if;
 b:=round(p_amount*c.bonus_pct/100,2); if c.max_bonus is not null then b:=least(b,c.max_bonus); end if;
 update public.deposit_requests set deposit_boost_campaign_id=c.id,deposit_boost_code=c.code,deposit_boost_pct=c.bonus_pct,deposit_boost_amount=b where id=d.id returning * into d;
 insert into public.deposit_boost_redemptions(campaign_id,deposit_request_id,user_id,bonus_amount) values(c.id,d.id,p_user_id,b);
 return d;
end $$;

create or replace function public.create_topup_deposit_request_with_boost(
 p_user_id uuid,p_investment_id uuid,p_amount numeric,p_method text,p_bonus_code text
) returns public.deposit_requests
language plpgsql security definer set search_path=public,pg_temp as $$
declare d public.deposit_requests; c public.deposit_boost_campaigns; b numeric;
begin
 if auth.uid() is null or auth.uid()<>p_user_id then raise exception 'AUTHORIZATION_REQUIRED'; end if;
 d:=public.create_topup_deposit_request(p_user_id,p_investment_id,p_amount,p_method);
 if nullif(trim(p_bonus_code),'') is null then return d; end if;
 select * into c from public.deposit_boost_campaigns where code=upper(trim(p_bonus_code)) and enabled=true for update;
 if not found or (c.starts_at is not null and now()<c.starts_at) or (c.ends_at is not null and now()>c.ends_at) then raise exception 'BOOST_CODE_INVALID_OR_EXPIRED'; end if;
 if p_amount<c.min_deposit then raise exception 'BOOST_MINIMUM_NOT_MET'; end if;
 if c.eligibility='new' then raise exception 'BOOST_NOT_ELIGIBLE'; end if;
 if c.max_redemptions is not null and (select count(*) from public.deposit_boost_redemptions r join public.deposit_requests dr on dr.id=r.deposit_request_id where r.campaign_id=c.id and dr.status in ('pending','confirmed'))>=c.max_redemptions then raise exception 'BOOST_LIMIT_REACHED'; end if;
 if (select count(*) from public.deposit_boost_redemptions r join public.deposit_requests dr on dr.id=r.deposit_request_id where r.campaign_id=c.id and r.user_id=p_user_id and dr.status in ('pending','confirmed'))>=c.per_user_limit then raise exception 'BOOST_ALREADY_USED'; end if;
 b:=round(p_amount*c.bonus_pct/100,2); if c.max_bonus is not null then b:=least(b,c.max_bonus); end if;
 update public.deposit_requests set deposit_boost_campaign_id=c.id,deposit_boost_code=c.code,deposit_boost_pct=c.bonus_pct,deposit_boost_amount=b where id=d.id returning * into d;
 insert into public.deposit_boost_redemptions(campaign_id,deposit_request_id,user_id,bonus_amount) values(c.id,d.id,p_user_id,b);
 return d;
end $$;


create or replace function public.create_crypto_deposit_request_with_boost(
 p_user_id uuid,p_amount numeric,p_strategy_id uuid,p_investment_id uuid,p_bonus_code text
) returns public.deposit_requests
language plpgsql security definer set search_path=public,pg_temp as $$
declare d public.deposit_requests; c public.deposit_boost_campaigns; b numeric; is_topup boolean:=p_investment_id is not null;
begin
 if auth.uid() is null or auth.uid()<>p_user_id then raise exception 'AUTHORIZATION_REQUIRED'; end if;
 d:=public.create_crypto_deposit_request(p_user_id,p_amount,p_strategy_id,p_investment_id);
 if nullif(trim(p_bonus_code),'') is null then return d; end if;
 select * into c from public.deposit_boost_campaigns where code=upper(trim(p_bonus_code)) and enabled=true for update;
 if not found or (c.starts_at is not null and now()<c.starts_at) or (c.ends_at is not null and now()>c.ends_at) then raise exception 'BOOST_CODE_INVALID_OR_EXPIRED'; end if;
 if p_amount<c.min_deposit then raise exception 'BOOST_MINIMUM_NOT_MET'; end if;
 if (c.eligibility='new' and is_topup) or (c.eligibility='topup' and not is_topup) then raise exception 'BOOST_NOT_ELIGIBLE'; end if;
 if c.max_redemptions is not null and (select count(*) from public.deposit_boost_redemptions r join public.deposit_requests dr on dr.id=r.deposit_request_id where r.campaign_id=c.id and dr.status in ('pending','confirmed'))>=c.max_redemptions then raise exception 'BOOST_LIMIT_REACHED'; end if;
 if (select count(*) from public.deposit_boost_redemptions r join public.deposit_requests dr on dr.id=r.deposit_request_id where r.campaign_id=c.id and r.user_id=p_user_id and dr.status in ('pending','confirmed'))>=c.per_user_limit then raise exception 'BOOST_ALREADY_USED'; end if;
 b:=round(p_amount*c.bonus_pct/100,2); if c.max_bonus is not null then b:=least(b,c.max_bonus); end if;
 update public.deposit_requests set deposit_boost_campaign_id=c.id,deposit_boost_code=c.code,deposit_boost_pct=c.bonus_pct,deposit_boost_amount=b where id=d.id returning * into d;
 insert into public.deposit_boost_redemptions(campaign_id,deposit_request_id,user_id,bonus_amount) values(c.id,d.id,p_user_id,b);
 return d;
end $$;

create or replace function public.apply_deposit_boost_after_confirmation()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare tx public.transactions; inv public.zynth_investments%rowtype; s public.zynth_strategies%rowtype; investment_id uuid; strategy_id uuid; bonus_units numeric;
begin
 if new.status<>'confirmed' or old.status='confirmed' or new.deposit_boost_amount<=0 or new.deposit_boost_applied_at is not null then return new; end if;
 select * into tx from public.transactions where reference=new.reference and type='deposit' order by created_at desc limit 1;
 investment_id:=nullif(tx.metadata->>'investment_id','')::uuid;
 strategy_id:=nullif(tx.metadata->>'strategy_id','')::uuid;
 if coalesce(tx.metadata->>'topup_intent','false')='true' or coalesce(tx.metadata->>'auto_invested','false')='true' or tx.metadata->>'funding_intent'='investment_topup' then
   if investment_id is null then
     select nullif(metadata->>'investment_id','')::uuid into investment_id from public.transactions where user_id=new.user_id and type='investment' and metadata->>'deposit_request_id'=new.id::text order by created_at desc limit 1;
   end if;
   select * into inv from public.zynth_investments where id=investment_id and user_id=new.user_id for update;
   if not found then raise exception 'BOOST_INVESTMENT_NOT_FOUND'; end if;
   select * into s from public.zynth_strategies where id=inv.strategy_id for update;
   if not found or s.status<>'active' then raise exception 'BOOST_STRATEGY_UNAVAILABLE'; end if;
   if s.maximum_investment is not null and inv.principal_remaining+new.deposit_boost_amount>s.maximum_investment then raise exception 'BOOST_EXCEEDS_STRATEGY_MAXIMUM'; end if;
   perform public.zynth_strategy_capacity_check(s.id,new.deposit_boost_amount);
   bonus_units:=new.deposit_boost_amount/nullif(s.nav,0);
   if bonus_units is null or bonus_units<=0 then raise exception 'INVALID_STRATEGY_NAV'; end if;
   update public.zynth_investments set principal=principal+new.deposit_boost_amount,principal_remaining=principal_remaining+new.deposit_boost_amount,units=inv.units+bonus_units,entry_nav=(inv.principal+new.deposit_boost_amount)/nullif(inv.units+bonus_units,0),current_value=current_value+new.deposit_boost_amount,updated_at=now() where id=inv.id;
   update public.zynth_strategies set total_units=total_units+bonus_units,updated_at=now() where id=s.id;
   insert into public.transactions(user_id,type,amount,status,reference,metadata) values(new.user_id,'investment',new.deposit_boost_amount,'completed','ZYN-BOOST-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),jsonb_build_object('source','deposit_boost','deposit_request_id',new.id,'investment_id',inv.id,'strategy_id',s.id,'nav',s.nav,'units',bonus_units,'campaign_id',new.deposit_boost_campaign_id));
   insert into public.zynth_investment_events(investment_id,user_id,strategy_id,event_type,amount,units,nav,metadata) values(inv.id,new.user_id,s.id,'adjusted',new.deposit_boost_amount,bonus_units,s.nav,jsonb_build_object('action','deposit_boost','deposit_request_id',new.id,'campaign_id',new.deposit_boost_campaign_id));
 else
   update public.users set main_wallet_balance=main_wallet_balance+new.deposit_boost_amount,updated_at=now() where id=new.user_id;
   insert into public.transactions(user_id,type,amount,status,reference,metadata) values(new.user_id,'manual_adjustment',new.deposit_boost_amount,'completed','ZYN-BOOST-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),jsonb_build_object('source','deposit_boost','deposit_request_id',new.id,'campaign_id',new.deposit_boost_campaign_id,'bonus_pct',new.deposit_boost_pct));
 end if;
 update public.deposit_requests set deposit_boost_applied_at=now() where id=new.id;
 insert into public.notifications(user_id,title,body,type,metadata) values(new.user_id,'Deposit Boost awarded','Your deposit was approved and a promotional bonus of ₦'||to_char(new.deposit_boost_amount,'FM999G999G999G990D00')||' has been added.','deposit',jsonb_build_object('deposit_request_id',new.id,'bonus_amount',new.deposit_boost_amount,'bonus_pct',new.deposit_boost_pct));
 insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata) values(coalesce(new.processed_by,new.user_id),'deposit_boost.awarded','deposit_request',new.id,jsonb_build_object('user_id',new.user_id,'bonus_amount',new.deposit_boost_amount,'bonus_pct',new.deposit_boost_pct,'campaign_id',new.deposit_boost_campaign_id));
 return new;
end $$;
drop trigger if exists trg_apply_deposit_boost_after_confirmation on public.deposit_requests;
create trigger trg_apply_deposit_boost_after_confirmation after update of status on public.deposit_requests
for each row execute function public.apply_deposit_boost_after_confirmation();
revoke all on function public.apply_deposit_boost_after_confirmation() from public, anon, authenticated;

create or replace function public.admin_list_deposit_boost_campaigns(p_admin_user_id uuid)
returns setof public.deposit_boost_campaigns language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null or auth.uid()<>p_admin_user_id or not public.zynth_has_role(auth.uid(),'admin') then raise exception 'ADMIN_AUTHORIZATION_REQUIRED'; end if;
 return query select * from public.deposit_boost_campaigns order by created_at desc;
end $$;
