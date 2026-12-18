CREATE OR REPLACE FUNCTION public.zynth_vault_statement_snapshot(p_user_id uuid, p_period_start date, p_period_end date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  u public.users%rowtype;
  opening_wallet numeric:=0;
  closing_wallet numeric:=0;
  opening_investment numeric:=0;
  closing_investment numeric:=0;
  opening_value numeric:=0;
  closing_value numeric:=0;
  deposits numeric:=0;
  investments numeric:=0;
  returns numeric:=0;
  fees numeric:=0;
  withdrawals numeric:=0;
  redemptions numeric:=0;
  ending_nav jsonb;
  transaction_summary jsonb;
  reconciliation numeric:=0;
begin
  if auth.role() is distinct from 'service_role' and (auth.uid() is null or auth.uid()<>p_user_id) then
    raise exception 'AUTHORIZATION_REQUIRED';
  end if;
  if p_period_start is null or p_period_end is null or p_period_end<p_period_start then
    raise exception 'INVALID_STATEMENT_PERIOD';
  end if;

  select * into u from public.users where id=p_user_id;
  if not found then raise exception 'USER_NOT_FOUND'; end if;

  -- Wallet history is reconstructed from the authoritative completed ledger.
  select coalesce(sum(case when t.direction='credit' then t.amount else -t.amount end),0)
    into opening_wallet
  from public.transactions t
  where t.user_id=p_user_id
    and t.status::text='completed'
    and t.created_at < p_period_start::timestamptz
    and t.direction in ('credit','debit');

  select coalesce(sum(case when t.direction='credit' then t.amount else -t.amount end),0)
    into closing_wallet
  from public.transactions t
  where t.user_id=p_user_id
    and t.status::text='completed'
    and t.created_at < (p_period_end+1)::timestamptz
    and t.direction in ('credit','debit');

  -- Investment holdings are reconstructed from investment events; settled P/L
  -- is deliberately excluded from units because it changes value, not ownership.
  with holdings as (
    select ie.strategy_id,
      sum(case
        when ie.event_type in ('created','adjusted') then ie.units
        when ie.event_type='redeemed' then -ie.units
        else 0 end) units
    from public.zynth_investment_events ie
    where ie.user_id=p_user_id
      and ie.created_at < p_period_start::timestamptz
    group by ie.strategy_id
  ), navs as (
    select h.strategy_id,h.units,
      (select nh.nav from public.zynth_nav_history nh
       where nh.strategy_id=h.strategy_id
         and nh.nav_date < p_period_start
       order by nh.nav_date desc,nh.id desc limit 1) nav
    from holdings h
  )
  select coalesce(sum(units*nav),0) into opening_investment
  from navs where units>0 and nav is not null;

  with holdings as (
    select ie.strategy_id,
      sum(case
        when ie.event_type in ('created','adjusted') then ie.units
        when ie.event_type='redeemed' then -ie.units
        else 0 end) units
    from public.zynth_investment_events ie
    where ie.user_id=p_user_id
      and ie.created_at < (p_period_end+1)::timestamptz
    group by ie.strategy_id
  ), navs as (
    select h.strategy_id,h.units,
      (select nh.nav from public.zynth_nav_history nh
       where nh.strategy_id=h.strategy_id
         and nh.nav_date<=p_period_end
       order by nh.nav_date desc,nh.id desc limit 1) nav
    from holdings h
  )
  select coalesce(sum(units*nav),0) into closing_investment
  from navs where units>0 and nav is not null;

  opening_value:=round(opening_wallet+opening_investment,2);
  closing_value:=round(closing_wallet+closing_investment,2);

  select
    coalesce(sum(case when t.type::text='deposit' then t.amount else 0 end),0),
    coalesce(sum(case when t.type::text in ('investment','topup') then t.amount else 0 end),0),
    coalesce(sum(case when t.type::text='fee_deduction' then t.amount else 0 end),0),
    coalesce(sum(case when t.type::text in ('withdrawal','profit_withdrawal') then t.amount else 0 end),0),
    coalesce(sum(case when t.type::text='investment_redemption' then t.amount else 0 end),0)
  into deposits,investments,fees,withdrawals,redemptions
  from public.transactions t
  where t.user_id=p_user_id
    and t.status::text='completed'
    and t.created_at >= p_period_start::timestamptz
    and t.created_at < (p_period_end+1)::timestamptz;

  select coalesce(sum(ie.amount) filter(where ie.event_type='settled'),0)
    into returns
  from public.zynth_investment_events ie
  where ie.user_id=p_user_id
    and ie.created_at >= p_period_start::timestamptz
    and ie.created_at < (p_period_end+1)::timestamptz;

  select coalesce(jsonb_agg(jsonb_build_object(
    'strategy_id',x.strategy_id,'strategy_name',x.name,'nav',x.nav
  ) order by x.name),'[]'::jsonb)
  into ending_nav
  from (
    select distinct on (s.id)
      s.id strategy_id,s.name,nh.nav
    from public.zynth_investments i
    join public.zynth_strategies s on s.id=i.strategy_id
    join public.zynth_nav_history nh on nh.strategy_id=s.id
      and nh.nav_date<=p_period_end
    where i.user_id=p_user_id
    order by s.id,nh.nav_date desc,nh.id desc
  ) x;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,'date',t.created_at,'type',t.type::text,
    'amount',t.amount,'status',t.status::text,'reference',t.reference
  ) order by t.created_at),'[]'::jsonb)
  into transaction_summary
  from public.transactions t
  where t.user_id=p_user_id
    and t.created_at >= p_period_start::timestamptz
    and t.created_at < (p_period_end+1)::timestamptz
    and t.status::text='completed';

  -- Redemptions move value from an investment into the user's wallet inside
  -- ZYNTH; they are reported separately but are not treated as an external
  -- loss of total account value. External withdrawals are the cash-out flow.
  reconciliation:=round(
    closing_value-(opening_value+deposits+returns-fees-withdrawals),2
  );

  return jsonb_build_object(
    'account_id',u.id,
    'account_email',u.email,
    'statement_period',jsonb_build_object('start',p_period_start,'end',p_period_end),
    'opening_balance',opening_value,
    'opening_wallet_balance',round(opening_wallet,2),
    'opening_investment_value',round(opening_investment,2),
    'deposits',round(deposits,2),
    'investments',round(investments,2),
    'returns',round(returns,2),
    'fees',round(fees,2),
    'withdrawals',round(withdrawals,2),
    'redemptions',round(redemptions,2),
    'closing_value',closing_value,
    'closing_wallet_balance',round(closing_wallet,2),
    'closing_investment_value',round(closing_investment,2),
    'ending_nav',ending_nav,
    'transaction_summary',transaction_summary,
    'vault_reconciliation_delta',reconciliation,
    'generated_at',now()
  );
end;
$function$
;
