-- Retire MT5 credential collection and remove its hard dependency from Trader reporting.
-- ZYNTH NAV, strategy, investor and settlement records are intentionally preserved.

create or replace function public.zynth_admin_trader_command_center(p_admin_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $function$
declare result jsonb;
begin
 if auth.uid() is null or auth.uid()<>p_admin_id or not public.zynth_has_role(auth.uid(),'admin') then
  raise exception 'Administrator access required';
 end if;
 select jsonb_build_object(
  'traders',coalesce((
   select jsonb_agg(jsonb_build_object(
    'id',u.id,'email',u.email,'full_name',u.full_name,'account_status',u.account_status,'role',u.role,
    'display_name',coalesce(tp.display_name,u.full_name,u.email,'Trader'),
    'profile',case when tp.user_id is null then null else jsonb_build_object('status',tp.status,'display_name',tp.display_name,'country',tp.country) end,
    'strategy_count',(select count(*) from public.zynth_strategies s where s.trader_id=u.id)
   ) order by u.created_at desc)
   from public.users u
   join public.zynth_user_roles ur on ur.user_id=u.id and ur.is_active
   join public.zynth_roles rr on rr.id=ur.role_id and rr.key='trader' and rr.is_active
   left join public.zynth_trader_profiles tp on tp.user_id=u.id
   where u.account_status='active' and (ur.expires_at is null or ur.expires_at>now())
  ),'[]'::jsonb),
  'applications','[]'::jsonb,
  'users',coalesce((
   select jsonb_agg(jsonb_build_object('id',eligible.id,'email',eligible.email,'full_name',eligible.full_name,'role',eligible.role,'account_status',eligible.account_status,'created_at',eligible.created_at) order by eligible.created_at desc)
   from (
    select u.id,u.email,u.full_name,u.role,u.account_status,u.created_at
    from public.users u
    where u.account_status='active'
     and not public.zynth_has_role(u.id,'trader')
     and not public.zynth_has_role(u.id,'admin')
    order by u.created_at desc
    limit 50
   ) eligible
  ),'[]'::jsonb)
 ) into result;
 return result;
end
$function$;

create or replace function public.zynth_submit_daily_report(
 p_strategy_id uuid,
 p_report_date date default null,
 p_closing_balance numeric default null,
 p_external_deposit numeric default 0,
 p_external_withdrawal numeric default 0,
 p_note text default null,
 p_positions_flat boolean default false,
 p_realized_pnl numeric default 0,
 p_unrealized_pnl numeric default 0
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
 s public.zynth_strategies%rowtype;
 cfg record;
 local_now timestamp;
 local_date date;
 local_time time;
 cycle_date date;
 start_t time;
 end_t time;
 opening numeric;
 prior_unrealized numeric;
 expected_pnl numeric;
 reported_pnl numeric;
 rid uuid;
begin
 if auth.uid() is null then raise exception 'AUTHORIZATION_REQUIRED'; end if;
 if not public.zynth_has_role(auth.uid(),'trader') then raise exception 'TRADER_ACCESS_REQUIRED'; end if;
 if not exists(select 1 from public.users where id=auth.uid() and account_status='active') then raise exception 'TRADER_ACCESS_REQUIRED'; end if;
 if not exists(select 1 from public.zynth_trader_profiles tp where tp.user_id=auth.uid() and tp.status in ('approved','active')) then raise exception 'TRADER_PROFILE_REQUIRED'; end if;

 select * into cfg from public.system_settings limit 1;
 start_t:=coalesce(cfg.trader_report_start_time,'06:00:00');
 end_t:=coalesce(cfg.trader_report_end_time,'23:00:00');
 select * into s from public.zynth_strategies where id=p_strategy_id and trader_id=auth.uid() for update;
 if not found then raise exception 'TRADER_STRATEGY_NOT_FOUND'; end if;
 if s.status<>'active' then raise exception 'STRATEGY_NOT_ACTIVE'; end if;

 local_now:=now() at time zone coalesce(nullif(s.timezone,''),nullif(cfg.settlement_timezone,''),'Africa/Lagos');
 local_date:=local_now::date;
 local_time:=local_now::time;
 if start_t=end_t then raise exception 'REPORTING_WINDOW_INVALID';
 elsif start_t<end_t then
  if local_time<start_t or local_time>=end_t then raise exception 'REPORTING_WINDOW_CLOSED'; end if;
  cycle_date:=local_date;
 else
  if local_time>=start_t then cycle_date:=local_date;
  elsif local_time<end_t then cycle_date:=local_date-1;
  else raise exception 'REPORTING_WINDOW_CLOSED';
  end if;
 end if;
 if p_closing_balance is null or p_closing_balance<0 or p_external_deposit<0 or p_external_withdrawal<0 or p_realized_pnl is null or p_unrealized_pnl is null then raise exception 'INVALID_REPORT'; end if;
 if exists(select 1 from public.zynth_daily_reports where strategy_id=s.id and report_cycle_date=cycle_date and status in('pending','confirmed')) then raise exception 'REPORT_ALREADY_EXISTS'; end if;
 opening:=coalesce(
  (select closing_balance from public.zynth_daily_reports where strategy_id=s.id and status='confirmed' and report_cycle_date<cycle_date order by report_cycle_date desc limit 1),
  nullif(s.current_reported_balance,0),
  nullif(s.starting_balance,0)
 );
 if opening is null or opening<=0 then raise exception 'NO_OPENING_BALANCE'; end if;
 prior_unrealized:=coalesce(
  (select unrealized_pnl from public.zynth_daily_reports where strategy_id=s.id and status='confirmed' and report_cycle_date<cycle_date order by report_cycle_date desc limit 1),0
 );
 expected_pnl:=round(p_realized_pnl+(p_unrealized_pnl-prior_unrealized),8);
 reported_pnl:=round(p_closing_balance-opening-(p_external_deposit-p_external_withdrawal),8);
 if abs(reported_pnl-expected_pnl)>0.01 then raise exception 'REPORT_PNL_RECONCILIATION_MISMATCH: expected %, reported %',expected_pnl,reported_pnl; end if;
 insert into public.zynth_daily_reports(
  strategy_id,trader_id,report_date,report_cycle_date,opening_balance,closing_balance,
  external_deposit,external_withdrawal,trading_pnl,realized_pnl,unrealized_pnl,
  prior_unrealized_pnl,return_pct,note,positions_flat
 ) values(
  s.id,auth.uid(),cycle_date,cycle_date,opening,p_closing_balance,
  p_external_deposit,p_external_withdrawal,reported_pnl,p_realized_pnl,p_unrealized_pnl,
  prior_unrealized,case when opening=0 then 0 else reported_pnl/opening*100 end,
  p_note,coalesce(p_positions_flat,false)
 ) returning id into rid;
 return jsonb_build_object(
  'report_id',rid,'report_date',cycle_date,'opening_balance',opening,'closing_balance',p_closing_balance,
  'trading_pnl',reported_pnl,'realized_pnl',p_realized_pnl,'unrealized_pnl',p_unrealized_pnl,
  'prior_unrealized_pnl',prior_unrealized,'report_window_start',start_t,'report_window_end',end_t
 );
end
$function$;

drop function if exists public.zynth_admin_update_trader_reporting_window(uuid,time,time);
drop function if exists public.zynth_admin_promote_trader(uuid,uuid);
drop table if exists public.zynth_trader_mt5_credentials;
