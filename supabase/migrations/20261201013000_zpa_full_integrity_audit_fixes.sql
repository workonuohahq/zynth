-- ZPA integrity hardening: qualification floors, retention-window accuracy,
-- separate earnings ledger, safe milestone config and full-withdrawal lifecycle.

alter table public.zynth_zpa_settings
  add column if not exists minimum_qualifying_investment numeric not null default 5500;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.zynth_zpa_settings'::regclass
      and conname='zynth_zpa_settings_minimum_qualifying_investment_check'
  ) then
    alter table public.zynth_zpa_settings
      add constraint zynth_zpa_settings_minimum_qualifying_investment_check
      check (minimum_qualifying_investment >= 0);
  end if;
end $$;

alter table public.zynth_zpa_earnings
  drop constraint if exists zynth_zpa_earnings_status_check;
alter table public.zynth_zpa_earnings
  add constraint zynth_zpa_earnings_status_check
  check (status = any (array[
    'qualifying','pending','month_end_withheld','available','withdrawn','failed','reversed'
  ]));

create or replace function public.zynth_admin_zpa_settings_v2(
  p_admin_id uuid,p_enabled boolean,p_qualification_days integer,
  p_settlement_days integer,p_capital_rate numeric,
  p_minimum_qualifying_investment numeric
)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare before_json jsonb; after_json jsonb;
begin
  if auth.uid() is null or auth.uid()<>p_admin_id
     or not public.zynth_has_role(p_admin_id,'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  if p_qualification_days not between 1 and 365 then raise exception 'INVALID_QUALIFICATION_PERIOD'; end if;
  if p_settlement_days not between 0 and 365 then raise exception 'INVALID_SETTLEMENT_PERIOD'; end if;
  if p_capital_rate<0 or p_capital_rate>100 then raise exception 'INVALID_CAPITAL_RATE'; end if;
  if p_minimum_qualifying_investment<0 or p_minimum_qualifying_investment>1000000000 then
    raise exception 'INVALID_MINIMUM_QUALIFYING_INVESTMENT';
  end if;
  select to_jsonb(s) into before_json from public.zynth_zpa_settings s
  where s.id='00000000-0000-0000-0000-000000000001';
  update public.zynth_zpa_settings
  set enabled=p_enabled,qualification_period_days=p_qualification_days,
      settlement_period_days=p_settlement_days,capital_incentive_rate=p_capital_rate,
      minimum_qualifying_investment=p_minimum_qualifying_investment,
      updated_at=now(),updated_by=p_admin_id
  where id='00000000-0000-0000-0000-000000000001';
  select to_jsonb(s) into after_json from public.zynth_zpa_settings s
  where s.id='00000000-0000-0000-0000-000000000001';
  insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
  values(p_admin_id,'zpa.settings_changed','zpa_settings',
    '00000000-0000-0000-0000-000000000001',
    jsonb_build_object('before',before_json,'after',after_json));
  return after_json;
end;
$function$;

revoke all on function public.zynth_admin_zpa_settings_v2(uuid,boolean,integer,integer,numeric,numeric) from public,anon;
grant execute on function public.zynth_admin_zpa_settings_v2(uuid,boolean,integer,integer,numeric,numeric) to authenticated;

create or replace function public.zynth_admin_zpa_milestones(p_admin_id uuid,p_milestones jsonb)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare item jsonb; v_threshold integer; v_reward numeric; v_order integer:=0; v_count integer;
begin
  if auth.uid() is null or auth.uid()<>p_admin_id
     or not public.zynth_has_role(p_admin_id,'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  if jsonb_typeof(coalesce(p_milestones,'null'::jsonb))<>'array'
     or jsonb_array_length(p_milestones)=0 then
    raise exception 'AT_LEAST_ONE_MILESTONE_REQUIRED';
  end if;
  select count(*) into v_count from jsonb_array_elements(p_milestones);
  if exists (
    select 1 from jsonb_array_elements(p_milestones) as items(value)
    where jsonb_typeof(value->'threshold')<>'number'
       or jsonb_typeof(value->'reward_amount')<>'number'
       or (value->>'threshold')::numeric<=0
       or (value->>'threshold')::numeric<>trunc((value->>'threshold')::numeric)
       or (value->>'reward_amount')::numeric<0
  ) then raise exception 'INVALID_MILESTONE'; end if;
  if (select count(distinct (value->>'threshold')::integer)
      from jsonb_array_elements(p_milestones) as items(value))<>v_count then
    raise exception 'DUPLICATE_MILESTONE';
  end if;

  for item in
    select value from jsonb_array_elements(p_milestones) as items(value)
    order by (value->>'threshold')::integer
  loop
    v_threshold:=(item->>'threshold')::integer;
    v_reward:=round((item->>'reward_amount')::numeric,2);
    v_order:=v_order+10;
    update public.zynth_zpa_milestones
    set reward_amount=v_reward,is_active=true,sort_order=v_order,updated_at=now()
    where threshold=v_threshold;
    if not found then
      insert into public.zynth_zpa_milestones(threshold,reward_amount,sort_order,is_active)
      values(v_threshold,v_reward,v_order,true);
    end if;
  end loop;

  update public.zynth_zpa_milestones
  set is_active=false,updated_at=now()
  where is_active and threshold not in (
    select (value->>'threshold')::integer
    from jsonb_array_elements(p_milestones) as items(value)
  );

  insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
  values(p_admin_id,'zpa.milestones_changed','zpa_milestones',null,
    jsonb_build_object('milestones',p_milestones,'removed_thresholds_deactivated',true));
  return (
    select coalesce(jsonb_agg(to_jsonb(m) order by m.threshold),'[]'::jsonb)
    from public.zynth_zpa_milestones m where m.is_active
  );
end;
$function$;

revoke all on function public.zynth_admin_zpa_milestones(uuid,jsonb) from public,anon;
grant execute on function public.zynth_admin_zpa_milestones(uuid,jsonb) to authenticated;

create or replace function public.zynth_admin_zpa_attribute(
  p_admin_id uuid,p_zpa_id uuid,p_investor_id uuid
)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare a public.zynth_zpa_acquisitions%rowtype;
begin
  if auth.uid() is null or auth.uid()<>p_admin_id
     or not public.zynth_has_role(auth.uid(),'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  if not exists(
    select 1 from public.users u
    where u.id=p_zpa_id and u.account_status='active'
      and (
        u.role::text='zpa'
        or exists(
          select 1 from public.zynth_user_roles ur
          join public.zynth_roles r on r.id=ur.role_id
          where ur.user_id=u.id and r.key='zpa'
            and ur.is_active and r.is_active
            and (ur.expires_at is null or ur.expires_at>now())
        )
      )
  ) then
    raise exception 'USER_IS_NOT_ZPA';
  end if;
  if p_zpa_id=p_investor_id then
    raise exception 'SELF_ZPA_ATTRIBUTION_NOT_ALLOWED';
  end if;
  if exists(select 1 from public.users where id=p_investor_id and account_status<>'active') then
    raise exception 'ACCOUNT_NOT_ELIGIBLE';
  end if;
  if exists(
    select 1 from public.users u
    where u.id=p_investor_id
      and (
        u.role::text='zpa'
        or exists(
          select 1 from public.zynth_user_roles ur
          join public.zynth_roles r on r.id=ur.role_id
          where ur.user_id=u.id and r.key='zpa'
            and ur.is_active and r.is_active
            and (ur.expires_at is null or ur.expires_at>now())
        )
      )
  ) then
    raise exception 'ZPA_USER_CANNOT_BE_ACQUIRED';
  end if;
  if exists(select 1 from public.users where id=p_investor_id and referred_by is not null) then
    raise exception 'INVESTOR_ALREADY_ATTRIBUTED_TO_REFERRER';
  end if;
  if exists(select 1 from public.zynth_investments where user_id=p_investor_id) then
    raise exception 'INVESTOR_ALREADY_INVESTED';
  end if;
  if exists(select 1 from public.zynth_zpa_acquisitions where investor_id=p_investor_id) then
    raise exception 'INVESTOR_ALREADY_ATTRIBUTED';
  end if;

  insert into public.zynth_zpa_acquisitions(zpa_id,investor_id,attribution_source)
  values(p_zpa_id,p_investor_id,'admin') returning * into a;
  insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
  values(auth.uid(),'zpa.attribution_admin','zpa_acquisition',a.id,
    jsonb_build_object('zpa_id',p_zpa_id,'investor_id',p_investor_id));
  return jsonb_build_object('ok',true,'acquisition_id',a.id);
end;
$function$;

revoke all on function public.zynth_admin_zpa_attribute(uuid,uuid,uuid) from public,anon;
grant execute on function public.zynth_admin_zpa_attribute(uuid,uuid,uuid) to authenticated;

create or replace function public.zynth_zpa_on_first_investment()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare a public.zynth_zpa_acquisitions%rowtype; s public.zynth_zpa_settings%rowtype; e public.zynth_zpa_earnings%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,0));
  if exists(select 1 from public.zynth_investments where user_id=new.user_id and id<>new.id) then
    return new;
  end if;
  select * into a from public.zynth_zpa_acquisitions
  where investor_id=new.user_id and status='awaiting_investment' for update;
  if not found then return new; end if;
  select * into s from public.zynth_zpa_settings
  where id='00000000-0000-0000-0000-000000000001';
  if not found then return new; end if;

  if new.principal<s.minimum_qualifying_investment then
    update public.zynth_zpa_acquisitions
    set first_investment_id=new.id,first_investment_amount=new.principal,
        status='failed',
        failure_reason='First investment was below the minimum qualifying amount of '||
          to_char(s.minimum_qualifying_investment,'FM999,999,999,990.00')||'.',
        updated_at=now()
    where id=a.id;
    insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
    values(a.zpa_id,'zpa.first_investment_below_minimum','zpa_acquisition',a.id,
      jsonb_build_object('investor_id',a.investor_id,'investment_id',new.id,
        'amount',new.principal,'minimum_qualifying_investment',s.minimum_qualifying_investment));
    perform public.zynth_emit_notification(a.zpa_id,'zpa.investment_below_minimum',
      jsonb_build_object('investor_id',a.investor_id,'amount',new.principal,
        'minimum',s.minimum_qualifying_investment),
      'Investor did not meet the qualifying minimum',
      'The first investment was below the ZPA qualifying minimum. No acquisition incentive was created.',
      'activity');
    return new;
  end if;

  -- An existing attributed investor remains eligible if the programme is paused
  -- after attribution. Pausing only blocks new referral-code claims.
  update public.zynth_zpa_acquisitions
  set first_investment_id=new.id,first_investment_amount=new.principal,
      qualifying_started_at=coalesce(new.invested_at,new.created_at),
      qualification_due_at=coalesce(new.invested_at,new.created_at)+
        make_interval(days=>s.qualification_period_days),
      status='qualifying',updated_at=now()
  where id=a.id returning * into a;

  insert into public.zynth_zpa_earnings(
    zpa_id,investor_id,acquisition_id,earning_type,status,amount,
    qualifying_amount,rate,investment_id,settlement_due_at,metadata
  ) values(
    a.zpa_id,a.investor_id,a.id,'capital_incentive','qualifying',
    round(new.principal*s.capital_incentive_rate/100,2),
    new.principal,s.capital_incentive_rate,new.id,null,
    jsonb_build_object('rule','first_qualifying_investment_only',
      'rate_snapshot',s.capital_incentive_rate,
      'qualification_period_days',s.qualification_period_days,
      'settlement_period_days',s.settlement_period_days,
      'minimum_qualifying_investment',s.minimum_qualifying_investment,
      'investment_id',new.id)
  ) on conflict do nothing returning * into e;

  insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
  values(a.zpa_id,'zpa.first_investment_qualifying','zpa_acquisition',a.id,
    jsonb_build_object('investor_id',a.investor_id,'investment_id',new.id,
      'amount',new.principal,'capital_incentive',coalesce(e.amount,0),
      'rate',s.capital_incentive_rate,'qualification_due_at',a.qualification_due_at));
  perform public.zynth_emit_notification(a.zpa_id,'zpa.investment_qualifying',
    jsonb_build_object('investor_id',a.investor_id,'amount',new.principal,'due_at',a.qualification_due_at),
    'Investor is qualifying',
    'A newly acquired investor has made their first qualifying investment. The qualification period is now running.',
    'activity');
  return new;
end;
$function$;

create or replace function public.zynth_process_zpa()
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  a record; e record; s public.zynth_zpa_settings%rowtype; m record;
  v_cycle date; v_count integer; v_tx uuid; v_ref text;
  v_released numeric:=0; v_qualified integer:=0; v_failed integer:=0; v_milestones integer:=0;
begin
  select * into s from public.zynth_zpa_settings
  where id='00000000-0000-0000-0000-000000000001' for update;
  if not found then return jsonb_build_object('ok',false,'error','ZPA_SETTINGS_MISSING'); end if;

  -- Do not freeze existing qualifications or earned payouts when new claims are paused.
  for a in
    select * from public.zynth_zpa_acquisitions
    where status='qualifying' and qualification_due_at<=now()
    order by qualification_due_at for update
  loop
    if exists(
      select 1 from public.zynth_investments i
      where i.id=a.first_investment_id and i.user_id=a.investor_id
        and (
          i.status='active'
          or exists(
            select 1 from public.zynth_investment_events ev
            where ev.investment_id=i.id and ev.event_type='redeemed'
              and ev.created_at>=a.qualification_due_at
          )
        )
        and not exists(
          select 1 from public.zynth_investment_events ev
          where ev.investment_id=i.id and ev.event_type='redeemed'
            and ev.created_at>=a.qualifying_started_at
            and ev.created_at<a.qualification_due_at
        )
    ) then
      v_cycle:=(date_trunc('month',a.qualification_due_at at time zone s.timezone))::date;
      update public.zynth_zpa_acquisitions
      set status='qualified',qualified_at=now(),cycle_month=v_cycle,updated_at=now()
      where id=a.id;
      update public.zynth_zpa_earnings e0
      set status='pending',
          settlement_due_at=now()+make_interval(days=>coalesce(
            nullif(e0.metadata->>'settlement_period_days','')::integer,s.settlement_period_days
          )),
          updated_at=now()
      where e0.acquisition_id=a.id and e0.earning_type='capital_incentive'
        and e0.status='qualifying';
      v_qualified:=v_qualified+1;
      perform public.zynth_emit_notification(a.zpa_id,'zpa.investor_qualified',
        jsonb_build_object('investor_id',a.investor_id,'qualified_at',now()),
        'Investor qualified',
        'An investor you acquired has completed the qualification period.','success');

      select count(*) into v_count from public.zynth_zpa_acquisitions
      where zpa_id=a.zpa_id and status='qualified' and cycle_month=v_cycle;
      for m in select * from public.zynth_zpa_milestones
        where is_active and threshold<=v_count order by threshold
      loop
        insert into public.zynth_zpa_earnings(
          zpa_id,earning_type,status,amount,cycle_month,milestone_threshold,milestone_reward,metadata
        ) values(
          a.zpa_id,'milestone','month_end_withheld',m.reward_amount,v_cycle,m.threshold,m.reward_amount,
          jsonb_build_object('qualified_investor_count',v_count,
            'incremental_reward',m.reward_amount,'rule','monthly_cycle',
            'reward_snapshot',m.reward_amount)
        )
        on conflict (zpa_id,cycle_month,milestone_threshold)
          where earning_type='milestone' do nothing;
        if found then
          v_milestones:=v_milestones+1;
          perform public.zynth_emit_notification(a.zpa_id,'zpa.milestone_reached',
            jsonb_build_object('cycle_month',v_cycle,'threshold',m.threshold,
              'reward',m.reward_amount,'qualified_count',v_count),
            'Milestone reached',
            'You reached '||m.threshold||' qualified investors this month. ₦'||
              to_char(m.reward_amount,'FM999,999,999,990.00')||
              ' has been recorded and is held until month-end.','success');
        end if;
      end loop;
    else
      update public.zynth_zpa_acquisitions
      set status='failed',
          failure_reason='First investment did not remain active through the full qualification period.',
          updated_at=now()
      where id=a.id;
      update public.zynth_zpa_earnings
      set status='failed',updated_at=now(),
          metadata=metadata||jsonb_build_object('failure_reason','Investment exited before qualification')
      where acquisition_id=a.id and earning_type='capital_incentive' and status='qualifying';
      v_failed:=v_failed+1;
      perform public.zynth_emit_notification(a.zpa_id,'zpa.investor_qualification_failed',
        jsonb_build_object('investor_id',a.investor_id),
        'Qualification failed',
        'An acquired investor exited before completing the qualification period. No acquisition incentive was credited.',
        'activity');
    end if;
  end loop;

  for e in
    select * from public.zynth_zpa_earnings
    where earning_type='capital_incentive' and status='pending'
      and settlement_due_at is not null and settlement_due_at<=now()
    order by settlement_due_at for update
  loop
    v_ref:='ZPA-CAP-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
    -- The ZPA earnings ledger is separate; do not credit main_wallet_balance as well.
    insert into public.transactions(user_id,type,amount,status,reference,metadata,processed_at)
    values(e.zpa_id,'zpa_commission',e.amount,'completed',v_ref,
      jsonb_build_object('zpa_earning_id',e.id,'earning_type','capital_incentive',
        'investor_id',e.investor_id,'investment_id',e.investment_id,
        'rate',e.rate,'qualifying_amount',e.qualifying_amount,'ledger_only',true),now())
    returning id into v_tx;
    update public.zynth_zpa_earnings
    set status='available',available_at=now(),credited_transaction_id=v_tx,updated_at=now()
    where id=e.id;
    insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
    values(e.zpa_id,'zpa.capital_incentive_credited','zpa_earning',e.id,
      jsonb_build_object('amount',e.amount,'transaction_id',v_tx,'reference',v_ref,'ledger_only',true));
    perform public.zynth_emit_notification(e.zpa_id,'zpa.capital_incentive_credited',
      jsonb_build_object('amount',e.amount,'reference',v_ref),
      'Capital incentive credited',
      '₦'||to_char(e.amount,'FM999,999,999,990.00')||
        ' is now available in your separate ZPA earnings balance.','success');
    v_released:=v_released+e.amount;
  end loop;

  for e in
    select * from public.zynth_zpa_earnings
    where earning_type='milestone' and status='month_end_withheld'
      and cycle_month<(date_trunc('month',now() at time zone s.timezone))::date
    order by cycle_month,created_at for update
  loop
    v_ref:='ZPA-MILE-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
    insert into public.transactions(user_id,type,amount,status,reference,metadata,processed_at)
    values(e.zpa_id,'zpa_commission',e.amount,'completed',v_ref,
      jsonb_build_object('zpa_earning_id',e.id,'earning_type','milestone',
        'cycle_month',e.cycle_month,'threshold',e.milestone_threshold,'ledger_only',true),now())
    returning id into v_tx;
    update public.zynth_zpa_earnings
    set status='available',available_at=now(),credited_transaction_id=v_tx,updated_at=now()
    where id=e.id;
    insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
    values(e.zpa_id,'zpa.milestone_released','zpa_earning',e.id,
      jsonb_build_object('amount',e.amount,'transaction_id',v_tx,'reference',v_ref,
        'cycle_month',e.cycle_month,'threshold',e.milestone_threshold,'ledger_only',true));
    perform public.zynth_emit_notification(e.zpa_id,'zpa.milestone_released',
      jsonb_build_object('amount',e.amount,'cycle_month',e.cycle_month,'threshold',e.milestone_threshold),
      'Month-end incentive released',
      'Your ₦'||to_char(e.amount,'FM999,999,999,990.00')||
        ' monthly ZPA milestone incentive is now available in your ZPA earnings balance.','success');
    v_released:=v_released+e.amount;
  end loop;

  return jsonb_build_object('ok',true,'program_enabled',s.enabled,
    'qualified',v_qualified,'failed',v_failed,'milestones_created',v_milestones,'released',v_released);
end;
$function$;

revoke all on function public.zynth_process_zpa() from public,anon,authenticated;
grant execute on function public.zynth_process_zpa() to service_role;

create or replace function public.zynth_zpa_dashboard(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare s public.zynth_zpa_settings%rowtype; v_code text; v_cycle date; v_next integer; v_next_reward numeric;
begin
  if auth.uid() is null or auth.uid()<>p_user_id
     or not public.zynth_has_role(p_user_id,'zpa') then raise exception 'ZPA_ACCESS_REQUIRED'; end if;
  perform public.zynth_process_zpa();
  select * into s from public.zynth_zpa_settings where id='00000000-0000-0000-0000-000000000001';
  select public.zynth_get_or_create_zpa_code(p_user_id) into v_code;
  v_cycle:=(date_trunc('month',now() at time zone s.timezone))::date;
  select m.threshold,m.reward_amount into v_next,v_next_reward
  from public.zynth_zpa_milestones m
  where m.is_active and m.threshold>(
    select count(*) from public.zynth_zpa_acquisitions a
    where a.zpa_id=p_user_id and a.status='qualified' and a.cycle_month=v_cycle
  ) order by m.threshold limit 1;

  return jsonb_build_object(
    'enabled',s.enabled,
    'settings',jsonb_build_object('qualification_period_days',s.qualification_period_days,
      'settlement_period_days',s.settlement_period_days,'capital_incentive_rate',s.capital_incentive_rate,
      'minimum_qualifying_investment',s.minimum_qualifying_investment,'timezone',s.timezone),
    'code',v_code,'link','/login?mode=signup&zpa='||v_code,'cycle_month',v_cycle,
    'qualified_investors',(select count(*) from public.zynth_zpa_acquisitions a
      where a.zpa_id=p_user_id and a.status='qualified' and a.cycle_month=v_cycle),
    'monthly_target',coalesce(v_next,0),'next_milestone',v_next,'next_reward',coalesce(v_next_reward,0),
    'qualified_capital',(select coalesce(sum(first_investment_amount),0)
      from public.zynth_zpa_acquisitions a where a.zpa_id=p_user_id and a.status='qualified'),
    'available',(select coalesce(sum(greatest(e.amount-e.withdrawn_amount,0)),0)
      from public.zynth_zpa_earnings e where e.zpa_id=p_user_id and e.status='available'
        and e.withdrawn_amount<e.amount),
    'qualifying',(select coalesce(sum(amount),0) from public.zynth_zpa_earnings e
      where e.zpa_id=p_user_id and e.status='qualifying'),
    'pending',(select coalesce(sum(amount),0) from public.zynth_zpa_earnings e
      where e.zpa_id=p_user_id and e.status='pending'),
    'month_end_withheld',(select coalesce(sum(amount),0) from public.zynth_zpa_earnings e
      where e.zpa_id=p_user_id and e.status='month_end_withheld'),
    'capital_incentives_earned',(select coalesce(sum(amount),0) from public.zynth_zpa_earnings e
      where e.zpa_id=p_user_id and e.earning_type='capital_incentive'
        and e.status not in ('failed','reversed')),
    'milestone_incentives_earned',(select coalesce(sum(amount),0) from public.zynth_zpa_earnings e
      where e.zpa_id=p_user_id and e.earning_type='milestone'
        and e.status not in ('failed','reversed')),
    'total_credited',(select coalesce(sum(amount),0) from public.zynth_zpa_earnings e
      where e.zpa_id=p_user_id and e.status in ('available','withdrawn')),
    'total_withdrawn',(select coalesce(sum((x.value->>'amount')::numeric),0)
      from public.withdrawal_requests w
      cross join lateral jsonb_array_elements(coalesce(w.metadata->'zpa_allocations','[]'::jsonb)) as x(value)
      where w.user_id=p_user_id and w.status='paid'),
    'total_paid',(select coalesce(sum((x.value->>'amount')::numeric),0)
      from public.withdrawal_requests w
      cross join lateral jsonb_array_elements(coalesce(w.metadata->'zpa_allocations','[]'::jsonb)) as x(value)
      where w.user_id=p_user_id and w.status='paid'),
    'acquisitions',(select coalesce(jsonb_agg(x order by x.attributed_at desc),'[]'::jsonb)
      from (select a.id,a.investor_id,a.status,a.first_investment_amount,a.qualifying_started_at,
        a.qualification_due_at,a.qualified_at,a.failure_reason,a.attributed_at,
        coalesce(u.full_name,'ZYNTH investor') investor_name
        from public.zynth_zpa_acquisitions a join public.users u on u.id=a.investor_id
        where a.zpa_id=p_user_id order by a.attributed_at desc limit 100) x),
    'earnings',(select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at desc),'[]'::jsonb)
      from (select * from public.zynth_zpa_earnings where zpa_id=p_user_id
        order by created_at desc limit 100) e)
  );
end;
$function$;

revoke all on function public.zynth_zpa_dashboard(uuid) from public,anon;
grant execute on function public.zynth_zpa_dashboard(uuid) to authenticated;

create or replace function public.zynth_admin_zpa_dashboard(p_admin_id uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare s public.zynth_zpa_settings%rowtype;
begin
  if auth.uid() is null or auth.uid()<>p_admin_id
     or not public.zynth_has_role(p_admin_id,'admin') then raise exception 'ADMIN_AUTHORIZATION_REQUIRED'; end if;
  select * into s from public.zynth_zpa_settings where id='00000000-0000-0000-0000-000000000001';
  perform public.zynth_process_zpa();

  return jsonb_build_object(
    'settings',to_jsonb(s),
    'active_zpa_count',(select count(*) from public.users u where u.account_status='active'
      and exists(select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
        where ur.user_id=u.id and r.key='zpa' and ur.is_active and r.is_active
          and (ur.expires_at is null or ur.expires_at>now()))),
    'milestones',(select coalesce(jsonb_agg(to_jsonb(m) order by m.threshold),'[]'::jsonb)
      from public.zynth_zpa_milestones m where m.is_active),
    'zpas',(select coalesce(jsonb_agg(x order by x.qualified_count desc,x.full_name),'[]'::jsonb)
      from (
        select u.id,u.full_name,u.email,u.account_status,
          (select c.code from public.zynth_zpa_codes c where c.zpa_id=u.id and c.active=true limit 1) zpa_code,
          (select count(*) from public.zynth_zpa_acquisitions a where a.zpa_id=u.id
            and a.status='qualified' and a.cycle_month=(date_trunc('month',now() at time zone s.timezone))::date) qualified_count,
          (select coalesce(sum(a.first_investment_amount),0) from public.zynth_zpa_acquisitions a
            where a.zpa_id=u.id and a.status='qualified') capital_acquired,
          (select coalesce(sum(greatest(e.amount-e.withdrawn_amount,0)),0)
            from public.zynth_zpa_earnings e where e.zpa_id=u.id
              and e.status='available' and e.withdrawn_amount<e.amount) available,
          (select coalesce(sum(e.amount),0) from public.zynth_zpa_earnings e
            where e.zpa_id=u.id and e.status='pending') pending,
          (select coalesce(sum(e.amount),0) from public.zynth_zpa_earnings e
            where e.zpa_id=u.id and e.status='month_end_withheld') month_end_withheld,
          (select coalesce(sum(e.amount),0) from public.zynth_zpa_earnings e
            where e.zpa_id=u.id and e.status not in ('failed','reversed')) total_earned
        from public.users u
        where exists(select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
          where ur.user_id=u.id and r.key='zpa' and ur.is_active and r.is_active
            and (ur.expires_at is null or ur.expires_at>now()))
      ) x),
    'recent_earnings',(select coalesce(jsonb_agg(x order by x.created_at desc),'[]'::jsonb)
      from (select e.*,coalesce(u.full_name,'ZPA') zpa_name,coalesce(iu.full_name,'Investor') investor_name
        from public.zynth_zpa_earnings e join public.users u on u.id=e.zpa_id
        left join public.users iu on iu.id=e.investor_id
        order by e.created_at desc limit 100) x)
  );
end;
$function$;

revoke all on function public.zynth_admin_zpa_dashboard(uuid) from public,anon;
grant execute on function public.zynth_admin_zpa_dashboard(uuid) to authenticated;
