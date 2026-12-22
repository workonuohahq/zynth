-- ZPA 30-day salary engine. Preserves the existing first-investment commission path.
alter table public.zynth_zpa_settings
  add column if not exists salary_enabled boolean not null default false,
  add column if not exists salary_amount numeric(18,2) not null default 0,
  add column if not exists salary_required_qualified_investors integer not null default 1,
  add column if not exists salary_min_retention_rate numeric(5,2) not null default 0;

alter table public.zynth_zpa_settings
  drop constraint if exists zynth_zpa_settings_salary_amount_check;
alter table public.zynth_zpa_settings
  add constraint zynth_zpa_settings_salary_amount_check check (salary_amount>=0);
alter table public.zynth_zpa_settings
  drop constraint if exists zynth_zpa_settings_salary_target_check;
alter table public.zynth_zpa_settings
  add constraint zynth_zpa_settings_salary_target_check check (salary_required_qualified_investors>=1);
alter table public.zynth_zpa_settings
  drop constraint if exists zynth_zpa_settings_salary_retention_check;
alter table public.zynth_zpa_settings
  add constraint zynth_zpa_settings_salary_retention_check check (salary_min_retention_rate>=0 and salary_min_retention_rate<=100);

create table if not exists public.zynth_zpa_salary_cycles (
  id uuid primary key default gen_random_uuid(),
  zpa_id uuid not null references public.users(id) on delete restrict,
  role_assigned_at timestamptz not null,
  cycle_number integer not null check (cycle_number>0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  salary_enabled boolean not null default false,
  salary_amount numeric(18,2) not null check (salary_amount>=0),
  required_qualified_investors integer not null check (required_qualified_investors>=1),
  minimum_retention_rate numeric(5,2) not null check (minimum_retention_rate>=0 and minimum_retention_rate<=100),
  qualified_investors integer not null default 0 check (qualified_investors>=0),
  retained_investors integer not null default 0 check (retained_investors>=0),
  retention_rate numeric(5,2) not null default 0 check (retention_rate>=0 and retention_rate<=100),
  status text not null default 'scheduled'
    check (status in ('scheduled','paid','missed','disabled','cancelled')),
  evaluated_at timestamptz,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint zynth_zpa_salary_cycle_window_check
    check (ends_at=starts_at+interval '720 hours'),
  constraint zynth_zpa_salary_cycle_unique
    unique (zpa_id,role_assigned_at,cycle_number)
);

create index if not exists zynth_zpa_salary_cycles_due_idx
  on public.zynth_zpa_salary_cycles(status,ends_at);
create index if not exists zynth_zpa_salary_cycles_zpa_idx
  on public.zynth_zpa_salary_cycles(zpa_id,starts_at desc);

alter table public.zynth_zpa_salary_cycles enable row level security;
revoke all on public.zynth_zpa_salary_cycles from public,anon,authenticated;

alter table public.zynth_zpa_earnings
  add column if not exists salary_cycle_id uuid
    references public.zynth_zpa_salary_cycles(id) on delete restrict;

alter table public.zynth_zpa_earnings
  drop constraint if exists zynth_zpa_earnings_earning_type_check;
alter table public.zynth_zpa_earnings
  add constraint zynth_zpa_earnings_earning_type_check
  check (earning_type=any(array['capital_incentive','milestone','salary']::text[]));

alter table public.zynth_zpa_earnings
  drop constraint if exists zynth_zpa_earnings_check;
alter table public.zynth_zpa_earnings
  add constraint zynth_zpa_earnings_check check (
    (earning_type='capital_incentive' and investment_id is not null
      and acquisition_id is not null and milestone_threshold is null
      and cycle_month is null and salary_cycle_id is null)
    or
    (earning_type='milestone' and investment_id is null
      and acquisition_id is null and milestone_threshold is not null
      and cycle_month is not null and salary_cycle_id is null)
    or
    (earning_type='salary' and investment_id is null
      and acquisition_id is null and milestone_threshold is null
      and cycle_month is null and salary_cycle_id is not null)
  );

create unique index if not exists zynth_zpa_salary_cycle_earning_unique
  on public.zynth_zpa_earnings(salary_cycle_id) where salary_cycle_id is not null;

-- Retire legacy milestone rules. Preserve already-available history, but never
-- release any old withheld milestone as a new credit.
update public.zynth_zpa_milestones
set is_active=false,updated_at=now()
where is_active;

update public.zynth_zpa_earnings
set status='reversed',updated_at=now(),
    metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object(
      'legacy_milestone_retired_at',now(),
      'retirement_reason','Milestone payouts retired; no retroactive credit'
    )
where earning_type='milestone' and status in ('qualifying','pending','month_end_withheld');

drop function if exists public.zynth_admin_zpa_milestones(uuid,jsonb);

create or replace function public.zynth_ensure_zpa_salary_cycle(
  p_zpa_id uuid,p_role_assigned_at timestamptz
) returns uuid
language plpgsql security definer set search_path to ''
as $function$
declare
  v_settings public.zynth_zpa_settings%rowtype;
  v_number integer;
  v_start timestamptz;
  v_id uuid;
begin
  if p_role_assigned_at is null then raise exception 'ZPA_ROLE_ASSIGNMENT_TIMESTAMP_REQUIRED'; end if;
  select * into v_settings from public.zynth_zpa_settings
  where id='00000000-0000-0000-0000-000000000001';
  if not found then raise exception 'ZPA_SETTINGS_MISSING'; end if;

  v_number:=greatest(1,floor(extract(epoch from (clock_timestamp()-p_role_assigned_at))/2592000)::integer+1);
  v_start:=p_role_assigned_at+((v_number-1)*interval '720 hours');

  insert into public.zynth_zpa_salary_cycles(
    zpa_id,role_assigned_at,cycle_number,starts_at,ends_at,
    salary_enabled,salary_amount,required_qualified_investors,minimum_retention_rate
  ) values (
    p_zpa_id,p_role_assigned_at,v_number,v_start,v_start+interval '720 hours',
    v_settings.salary_enabled,v_settings.salary_amount,
    v_settings.salary_required_qualified_investors,v_settings.salary_min_retention_rate
  )
  on conflict (zpa_id,role_assigned_at,cycle_number) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.zynth_zpa_salary_cycles
    where zpa_id=p_zpa_id and role_assigned_at=p_role_assigned_at
      and cycle_number=v_number;
  end if;
  return v_id;
end;
$function$;

revoke all on function public.zynth_ensure_zpa_salary_cycle(uuid,timestamptz)
  from public,anon,authenticated;

create or replace function public.zynth_zpa_salary_role_sync()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare v_role_key text; v_assignment_at timestamptz;
begin
  if tg_op='DELETE' then
    select r.key into v_role_key from public.zynth_roles r where r.id=old.role_id;
    if v_role_key='zpa' then
      update public.zynth_zpa_salary_cycles
      set status='cancelled',evaluated_at=now(),
          failure_reason='ZPA role assignment was removed before evaluation.',updated_at=now()
      where zpa_id=old.user_id and role_assigned_at=old.assigned_at and status='scheduled';
    end if;
    return old;
  end if;

  select r.key into v_role_key from public.zynth_roles r
  where r.id=new.role_id and r.is_active;
  if v_role_key is distinct from 'zpa' then return new; end if;

  if new.is_active and (new.expires_at is null or new.expires_at>now()) then
    if tg_op='INSERT' or not old.is_active or old.assigned_at is distinct from new.assigned_at then
      perform public.zynth_ensure_zpa_salary_cycle(new.user_id,new.assigned_at);
    end if;
  elsif tg_op='UPDATE' and old.is_active and not new.is_active then
    update public.zynth_zpa_salary_cycles
    set status='cancelled',evaluated_at=now(),
        failure_reason='ZPA role assignment was deactivated before evaluation.',updated_at=now()
    where zpa_id=new.user_id and role_assigned_at=old.assigned_at and status='scheduled';
  end if;
  return new;
end;
$function$;

revoke all on function public.zynth_zpa_salary_role_sync() from public,anon,authenticated;

drop trigger if exists trg_zynth_zpa_salary_role_sync on public.zynth_user_roles;
create trigger trg_zynth_zpa_salary_role_sync
after insert or delete or update of is_active,assigned_at on public.zynth_user_roles
for each row execute function public.zynth_zpa_salary_role_sync();

-- Keep existing ZPA assignment timestamps stable when an administrator changes
-- another role. Removing and later re-adding ZPA still starts a fresh cycle.
CREATE OR REPLACE FUNCTION public.zynth_admin_set_user_roles(p_admin_id uuid, p_user_id uuid, p_role_keys text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  k text;
  v_role_id uuid;
  old_keys text[];
  new_keys text[];
  target_is_admin boolean;
  actor_is_admin boolean;
  v_zpa_code text;
begin
  if auth.uid() is null or auth.uid() <> p_admin_id
     or not public.zynth_has_role(auth.uid(), 'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  if not exists(select 1 from public.users where id = p_user_id) then
    raise exception 'USER_NOT_FOUND';
  end if;
  if p_role_keys is null or coalesce(array_length(p_role_keys, 1), 0) = 0 then
    raise exception 'AT_LEAST_ONE_ROLE_REQUIRED';
  end if;

  perform private.zynth_sync_investor_role(p_user_id);

  select coalesce(array_agg(r.key order by r.key), '{}'::text[])
  into old_keys
  from public.zynth_user_roles ur
  join public.zynth_roles r on r.id = ur.role_id
  where ur.user_id = p_user_id and ur.is_active;

  select coalesce(array_agg(distinct lower(trim(x)) order by lower(trim(x))), '{}'::text[])
  into new_keys
  from unnest(p_role_keys) x
  where lower(trim(x)) <> ''
    and exists(select 1 from public.zynth_roles r where r.key = lower(trim(x)) and r.is_active);

  if coalesce(array_length(new_keys, 1), 0) <> coalesce(array_length(p_role_keys, 1), 0) then
    raise exception 'INVALID_ROLE_SELECTED';
  end if;

  if ('investor' = any(old_keys)) is distinct from ('investor' = any(new_keys)) then
    raise exception 'INVESTOR_ROLE_IS_AUTOMATIC_ONLY';
  end if;
  if 'investor' = any(new_keys) and not private.zynth_has_qualified_investment(p_user_id) then
    raise exception 'INVESTOR_NOT_QUALIFIED';
  end if;

  actor_is_admin := public.zynth_has_role(auth.uid(), 'admin');
  target_is_admin := 'admin' = any(new_keys);

  if p_user_id = auth.uid() and not target_is_admin then
    raise exception 'CANNOT_REMOVE_ADMIN_ACCESS_FROM_SELF';
  end if;

  delete from public.zynth_user_roles ur
  where ur.user_id=p_user_id
    and not (
      exists (
        select 1 from public.zynth_roles r
        where r.id=ur.role_id and r.key='zpa'
      )
      and 'zpa'=any(new_keys)
      and ur.is_active
      and (ur.expires_at is null or ur.expires_at>now())
    );

  foreach k in array new_keys loop
    select id into v_role_id from public.zynth_roles where key = k;
    insert into public.zynth_user_roles(user_id, role_id, assigned_by, is_active)
    values(p_user_id, v_role_id, auth.uid(), true)
    on conflict (user_id,role_id) do nothing;
  end loop;

  update public.users
  set role = (case
    when 'admin' = any(new_keys) then 'admin'::user_role
    when 'trader' = any(new_keys) then 'trader'::user_role
    when 'zpa' = any(new_keys) then 'zpa'::user_role
    else 'user'::user_role end),
    updated_at = pg_catalog.now()
  where id = p_user_id;

  if 'zpa' = any(new_keys) then
    select c.code into v_zpa_code
    from public.zynth_zpa_codes c
    where c.zpa_id = p_user_id
    limit 1;

    if v_zpa_code is null then
      v_zpa_code := 'ZPA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
      insert into public.zynth_zpa_codes(zpa_id, code, active)
      values(p_user_id, v_zpa_code, true);
    else
      update public.zynth_zpa_codes
      set active = true, updated_at = pg_catalog.now()
      where zpa_id = p_user_id;
    end if;
  end if;

  insert into public.audit_logs(actor_user_id, action, target_type, target_id, metadata)
  values(auth.uid(), 'user.roles_changed', 'user', p_user_id,
    jsonb_build_object('from', old_keys, 'to', new_keys, 'zpa_code', v_zpa_code));

  return jsonb_build_object('ok', true, 'user_id', p_user_id, 'roles', new_keys, 'zpa_code', v_zpa_code);
end;
$function$;


-- Existing ZPAs begin on the current 30-day boundary aligned to their original
-- role-assignment timestamp. No historical salary is back-paid.
do $backfill$
declare r record;
begin
  for r in
    select ur.user_id,ur.assigned_at
    from public.zynth_user_roles ur
    join public.zynth_roles role on role.id=ur.role_id
    where role.key='zpa' and role.is_active and ur.is_active
      and (ur.expires_at is null or ur.expires_at>now())
  loop
    perform public.zynth_ensure_zpa_salary_cycle(r.user_id,r.assigned_at);
  end loop;
end;
$backfill$;

-- Remove milestone creation and release from the existing scheduled processor,
-- while leaving the 5% first-investment commission and qualification pipeline intact.
CREATE OR REPLACE FUNCTION public.zynth_process_zpa()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a record; e record; c record; s public.zynth_zpa_settings%rowtype;
  v_cycle date; v_tx uuid; v_ref text;
  v_released numeric:=0; v_qualified integer:=0; v_failed integer:=0;
  v_salary_cycles integer:=0; v_salary_paid numeric:=0;
  v_qualified_count integer:=0; v_retained_count integer:=0; v_retention_rate numeric:=0;
  v_salary_earning_id uuid; v_salary_tx_id uuid; v_salary_ref text;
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



  -- Cancel any unprocessed cycle whose ZPA role assignment has ended.
  update public.zynth_zpa_salary_cycles sc
  set status='cancelled',evaluated_at=now(),
      failure_reason='ZPA role was no longer active at the scheduled evaluation.',
      updated_at=now()
  where sc.status='scheduled'
    and not exists (
      select 1 from public.zynth_user_roles ur
      join public.zynth_roles r on r.id=ur.role_id
      where ur.user_id=sc.zpa_id and r.key='zpa' and ur.is_active and r.is_active
        and ur.assigned_at=sc.role_assigned_at
        and (ur.expires_at is null or ur.expires_at>now())
    );

  -- Salary cycles are locked and evaluated transactionally. Repeated scheduler
  -- runs cannot create a second earning because each cycle has one unique ledger row.
  loop
    select sc.* into c
    from public.zynth_zpa_salary_cycles sc
    where sc.status='scheduled' and sc.ends_at<=now()
      and exists (
        select 1 from public.zynth_user_roles ur
        join public.zynth_roles r on r.id=ur.role_id
        where ur.user_id=sc.zpa_id and r.key='zpa' and ur.is_active and r.is_active
          and ur.assigned_at=sc.role_assigned_at
          and (ur.expires_at is null or ur.expires_at>now())
      )
    order by sc.ends_at,sc.zpa_id
    limit 1
    for update of sc skip locked;
    if not found then exit; end if;

    select count(*) into v_qualified_count
    from public.zynth_zpa_acquisitions acq
    where acq.zpa_id=c.zpa_id and acq.status='qualified'
      and acq.qualification_due_at>=c.starts_at
      and acq.qualification_due_at<c.ends_at;

    select count(*) into v_retained_count
    from public.zynth_zpa_acquisitions acq
    where acq.zpa_id=c.zpa_id and acq.status='qualified'
      and acq.qualification_due_at>=c.starts_at
      and acq.qualification_due_at<c.ends_at
      and exists (
        select 1 from public.zynth_investments i
        where i.user_id=a.investor_id
          and coalesce(i.invested_at,i.created_at)<c.ends_at
          and (
            (i.status='active' and coalesce(i.principal_remaining,i.principal,0)>0)
            or exists (
              select 1 from public.zynth_investment_events ev
              where ev.investment_id=i.id and ev.event_type='redeemed'
                and ev.created_at>c.ends_at
            )
          )
          and not exists (
            select 1 from public.zynth_investment_events ev
            where ev.investment_id=i.id and ev.event_type='redeemed'
              and ev.created_at<=c.ends_at
          )
      );

    v_retention_rate:=case when v_qualified_count>0
      then round(v_retained_count::numeric*100/v_qualified_count,2) else 0 end;

    if not c.salary_enabled then
      update public.zynth_zpa_salary_cycles
      set status='disabled',qualified_investors=v_qualified_count,
          retained_investors=v_retained_count,retention_rate=v_retention_rate,
          evaluated_at=now(),failure_reason='Salary programme was disabled for this cycle.',
          updated_at=now()
      where id=c.id;
    elsif v_qualified_count>=c.required_qualified_investors
       and v_retention_rate>=c.minimum_retention_rate then
      v_salary_earning_id:=null;
      insert into public.zynth_zpa_earnings(
        zpa_id,earning_type,status,amount,qualifying_amount,rate,salary_cycle_id,metadata
      ) values (
        c.zpa_id,'salary','available',c.salary_amount,0,0,c.id,
        jsonb_build_object('cycle_number',c.cycle_number,'starts_at',c.starts_at,
          'ends_at',c.ends_at,'required_qualified_investors',c.required_qualified_investors,
          'qualified_investors',v_qualified_count,
          'minimum_retention_rate',c.minimum_retention_rate,
          'retention_rate',v_retention_rate,'retained_investors',v_retained_count,
          'rule','zpa_30_day_salary_cycle')
      )
      on conflict (salary_cycle_id) where salary_cycle_id is not null do nothing
      returning id into v_salary_earning_id;

      if v_salary_earning_id is not null then
        v_salary_ref:='ZPA-SAL-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
        insert into public.transactions(user_id,type,amount,status,reference,metadata,processed_at)
        values(c.zpa_id,'zpa_salary',c.salary_amount,'completed',v_salary_ref,
          jsonb_build_object('zpa_earning_id',v_salary_earning_id,
            'salary_cycle_id',c.id,'cycle_number',c.cycle_number,
            'earning_type','salary','ledger_only',true),now())
        returning id into v_salary_tx_id;

        update public.zynth_zpa_earnings
        set credited_transaction_id=v_salary_tx_id,available_at=now(),updated_at=now()
        where id=v_salary_earning_id;
      end if;

      update public.zynth_zpa_salary_cycles
      set status='paid',qualified_investors=v_qualified_count,
          retained_investors=v_retained_count,retention_rate=v_retention_rate,
          evaluated_at=now(),failure_reason=null,updated_at=now()
      where id=c.id;
      v_salary_cycles:=v_salary_cycles+1;
      v_salary_paid:=v_salary_paid+c.salary_amount;

      insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
      values(c.zpa_id,'zpa.salary_cycle_paid','zpa_salary_cycle',c.id,
        jsonb_build_object('amount',c.salary_amount,'qualified_investors',v_qualified_count,
          'retained_investors',v_retained_count,'retention_rate',v_retention_rate,
          'transaction_id',v_salary_tx_id,'reference',v_salary_ref));
      perform public.zynth_emit_notification(c.zpa_id,'zpa.salary_cycle_paid',
        jsonb_build_object('amount',c.salary_amount,'cycle_number',c.cycle_number,
          'qualified_investors',v_qualified_count,'retention_rate',v_retention_rate),
        'ZPA salary credited',
        'Your 30-day ZPA salary of ₦'||to_char(c.salary_amount,'FM999,999,999,990.00')||
          ' is now available in your ZPA earnings balance.','success');
    else
      update public.zynth_zpa_salary_cycles
      set status='missed',qualified_investors=v_qualified_count,
          retained_investors=v_retained_count,retention_rate=v_retention_rate,
          evaluated_at=now(),
          failure_reason=case
            when v_qualified_count<c.required_qualified_investors
              and v_retention_rate<c.minimum_retention_rate then 'qualified_investor_target_and_retention_not_met'
            when v_qualified_count<c.required_qualified_investors then 'qualified_investor_target_not_met'
            else 'retention_threshold_not_met' end,
          updated_at=now()
      where id=c.id;
      v_salary_cycles:=v_salary_cycles+1;
      insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
      values(c.zpa_id,'zpa.salary_cycle_missed','zpa_salary_cycle',c.id,
        jsonb_build_object('qualified_investors',v_qualified_count,
          'required_qualified_investors',c.required_qualified_investors,
          'retained_investors',v_retained_count,
          'minimum_retention_rate',c.minimum_retention_rate,
          'retention_rate',v_retention_rate,'reason',case
            when v_qualified_count<c.required_qualified_investors
              and v_retention_rate<c.minimum_retention_rate then 'qualified_investor_target_and_retention_not_met'
            when v_qualified_count<c.required_qualified_investors then 'qualified_investor_target_not_met'
            else 'retention_threshold_not_met' end));
      perform public.zynth_emit_notification(c.zpa_id,'zpa.salary_cycle_missed',
        jsonb_build_object('cycle_number',c.cycle_number,
          'qualified_investors',v_qualified_count,'retention_rate',v_retention_rate),
        'ZPA salary cycle completed',
        'This cycle did not meet the salary requirements. No salary was credited. Your next cycle will begin on schedule.',
        'activity');
    end if;

    -- Advance exactly 30 days from the previous scheduled boundary, never from
    -- the delayed processor execution time.
    insert into public.zynth_zpa_salary_cycles(
      zpa_id,role_assigned_at,cycle_number,starts_at,ends_at,
      salary_enabled,salary_amount,required_qualified_investors,minimum_retention_rate
    )
    select c.zpa_id,c.role_assigned_at,c.cycle_number+1,c.ends_at,
      c.ends_at+interval '720 hours',s.salary_enabled,s.salary_amount,
      s.salary_required_qualified_investors,s.salary_min_retention_rate
    where exists (
      select 1 from public.zynth_user_roles ur
      join public.zynth_roles r on r.id=ur.role_id
      where ur.user_id=c.zpa_id and r.key='zpa' and ur.is_active and r.is_active
        and ur.assigned_at=c.role_assigned_at
        and (ur.expires_at is null or ur.expires_at>now())
    )
    on conflict (zpa_id,role_assigned_at,cycle_number) do nothing;
  end loop;


  return jsonb_build_object('ok',true,'program_enabled',s.enabled,
    'qualified',v_qualified,'failed',v_failed,'salary_cycles_evaluated',v_salary_cycles,'salary_paid',v_salary_paid,'released',v_released);
end;
$function$;


create or replace function public.zynth_zpa_salary_dashboard(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_assigned_at timestamptz;
  v_cycle public.zynth_zpa_salary_cycles%rowtype;
  v_qualified integer:=0;
  v_retained integer:=0;
  v_rate numeric:=0;
begin
  if auth.uid() is null or auth.uid()<>p_user_id
     or not public.zynth_has_role(p_user_id,'zpa') then
    raise exception 'ZPA_ACCESS_REQUIRED';
  end if;

  select ur.assigned_at into v_assigned_at
  from public.zynth_user_roles ur
  join public.zynth_roles r on r.id=ur.role_id
  where ur.user_id=p_user_id and r.key='zpa' and ur.is_active and r.is_active
    and (ur.expires_at is null or ur.expires_at>now())
  order by ur.assigned_at desc limit 1;
  if v_assigned_at is null then raise exception 'ZPA_ROLE_ASSIGNMENT_NOT_FOUND'; end if;

  perform public.zynth_ensure_zpa_salary_cycle(p_user_id,v_assigned_at);
  select * into v_cycle from public.zynth_zpa_salary_cycles
  where zpa_id=p_user_id and role_assigned_at=v_assigned_at and status='scheduled'
  order by cycle_number desc limit 1;

  if found then
    select count(*) into v_qualified from public.zynth_zpa_acquisitions a
    where a.zpa_id=p_user_id and a.status='qualified'
      and a.qualification_due_at>=v_cycle.starts_at
      and a.qualification_due_at<v_cycle.ends_at;

    select count(*) into v_retained from public.zynth_zpa_acquisitions a
    where a.zpa_id=p_user_id and a.status='qualified'
      and a.qualification_due_at>=v_cycle.starts_at
      and a.qualification_due_at<v_cycle.ends_at
      and exists (
        select 1 from public.zynth_investments i
        where i.user_id=a.investor_id
          and coalesce(i.invested_at,i.created_at)<least(v_cycle.ends_at,now())
          and (
            (i.status='active' and coalesce(i.principal_remaining,i.principal,0)>0)
            or exists (
              select 1 from public.zynth_investment_events ev
              where ev.investment_id=i.id and ev.event_type='redeemed'
                and ev.created_at>least(v_cycle.ends_at,now())
            )
          )
          and not exists (
            select 1 from public.zynth_investment_events ev
            where ev.investment_id=i.id and ev.event_type='redeemed'
              and ev.created_at<=least(v_cycle.ends_at,now())
          )
      );
    v_rate:=case when v_qualified>0 then round(v_retained::numeric*100/v_qualified,2) else 0 end;
  end if;

  return jsonb_build_object(
    'server_now',now(),
    'current_cycle',case when v_cycle.id is null then null else
      jsonb_build_object('id',v_cycle.id,'cycle_number',v_cycle.cycle_number,
        'starts_at',v_cycle.starts_at,'ends_at',v_cycle.ends_at,
        'salary_enabled',v_cycle.salary_enabled,'salary_amount',v_cycle.salary_amount,
        'required_qualified_investors',v_cycle.required_qualified_investors,
        'minimum_retention_rate',v_cycle.minimum_retention_rate,
        'qualified_investors',v_qualified,'retained_investors',v_retained,
        'retention_rate',v_rate,'status',v_cycle.status) end,
    'history',(select coalesce(jsonb_agg(jsonb_build_object(
        'id',h.id,'cycle_number',h.cycle_number,'starts_at',h.starts_at,'ends_at',h.ends_at,
        'salary_amount',h.salary_amount,'required_qualified_investors',h.required_qualified_investors,
        'minimum_retention_rate',h.minimum_retention_rate,'qualified_investors',h.qualified_investors,
        'retained_investors',h.retained_investors,'retention_rate',h.retention_rate,
        'status',h.status,'evaluated_at',h.evaluated_at,'failure_reason',h.failure_reason,
        'credited_amount',coalesce(e.amount,0)
      ) order by h.cycle_number desc),'[]'::jsonb)
      from public.zynth_zpa_salary_cycles h
      left join public.zynth_zpa_earnings e on e.salary_cycle_id=h.id
      where h.zpa_id=p_user_id)
  );
end;
$function$;

revoke all on function public.zynth_zpa_salary_dashboard(uuid) from public,anon;
grant execute on function public.zynth_zpa_salary_dashboard(uuid) to authenticated;

create or replace function public.zynth_admin_zpa_salary_dashboard(p_admin_id uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare s public.zynth_zpa_settings%rowtype;
begin
  if auth.uid() is null or auth.uid()<>p_admin_id
     or not public.zynth_has_role(p_admin_id,'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  select * into s from public.zynth_zpa_settings
  where id='00000000-0000-0000-0000-000000000001';
  return jsonb_build_object(
    'settings',jsonb_build_object('enabled',s.salary_enabled,'salary_amount',s.salary_amount,
      'required_qualified_investors',s.salary_required_qualified_investors,
      'minimum_retention_rate',s.salary_min_retention_rate,'updated_at',s.updated_at),
    'cycles',(select coalesce(jsonb_agg(x order by x.ends_at desc),'[]'::jsonb)
      from (select c.*,coalesce(u.full_name,'ZPA') zpa_name,
        (select coalesce(sum(e.amount),0) from public.zynth_zpa_earnings e
          where e.salary_cycle_id=c.id) credited_amount
        from public.zynth_zpa_salary_cycles c
        join public.users u on u.id=c.zpa_id
        order by c.ends_at desc limit 100) x)
  );
end;
$function$;

revoke all on function public.zynth_admin_zpa_salary_dashboard(uuid) from public,anon;
grant execute on function public.zynth_admin_zpa_salary_dashboard(uuid) to authenticated;

create or replace function public.zynth_admin_zpa_salary_settings(
  p_admin_id uuid,p_enabled boolean,p_salary_amount numeric,
  p_required_qualified_investors integer,p_minimum_retention_rate numeric
) returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  before_json jsonb;
  after_json jsonb;
begin
  if auth.uid() is null or auth.uid()<>p_admin_id
     or not public.zynth_has_role(p_admin_id,'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  if p_salary_amount is null or p_salary_amount<0 or p_salary_amount>1000000000000
     or p_required_qualified_investors is null or p_required_qualified_investors<1
     or p_required_qualified_investors>1000000
     or p_minimum_retention_rate is null or p_minimum_retention_rate<0
     or p_minimum_retention_rate>100
     or (p_enabled and p_salary_amount<=0) then
    raise exception 'INVALID_ZPA_SALARY_SETTINGS';
  end if;

  select to_jsonb(s) into before_json from public.zynth_zpa_settings s
  where s.id='00000000-0000-0000-0000-000000000001';

  update public.zynth_zpa_settings
  set salary_enabled=p_enabled,salary_amount=round(p_salary_amount,2),
      salary_required_qualified_investors=p_required_qualified_investors,
      salary_min_retention_rate=round(p_minimum_retention_rate,2),
      updated_at=now(),updated_by=p_admin_id
  where id='00000000-0000-0000-0000-000000000001';

  -- Admin changes immediately update every still-open cycle. Closed cycles are immutable.
  update public.zynth_zpa_salary_cycles
  set salary_enabled=p_enabled,salary_amount=round(p_salary_amount,2),
      required_qualified_investors=p_required_qualified_investors,
      minimum_retention_rate=round(p_minimum_retention_rate,2),updated_at=now()
  where status='scheduled';

  select to_jsonb(s) into after_json from public.zynth_zpa_settings s
  where s.id='00000000-0000-0000-0000-000000000001';
  insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
  values(p_admin_id,'zpa.salary_settings_changed','zpa_salary_settings',
    '00000000-0000-0000-0000-000000000001',
    jsonb_build_object('before',before_json,'after',after_json,
      'open_cycles_updated',true));
  return after_json;
end;
$function$;

revoke all on function public.zynth_admin_zpa_salary_settings(uuid,boolean,numeric,integer,numeric)
  from public,anon;
grant execute on function public.zynth_admin_zpa_salary_settings(uuid,boolean,numeric,integer,numeric)
  to authenticated;

-- Remove the last dashboard-side milestone eligibility lookups. Historical
-- earning rows remain visible only as labelled reconciliation entries.
CREATE OR REPLACE FUNCTION public.zynth_admin_zpa_dashboard(p_admin_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'zpas',(select coalesce(jsonb_agg(x order by x.qualified_count desc,x.full_name),'[]'::jsonb)
      from (
        select u.id,u.full_name,u.email,u.account_status,
          (select c.code from public.zynth_zpa_codes c where c.zpa_id=u.id and c.active=true limit 1) zpa_code,
          (select count(*) from public.zynth_zpa_acquisitions a where a.zpa_id=u.id
            and a.status='qualified') qualified_count,
          (select coalesce(sum(a.first_investment_amount),0) from public.zynth_zpa_acquisitions a
            where a.zpa_id=u.id and a.status='qualified') capital_acquired,
          (select coalesce(sum(greatest(e.amount-e.withdrawn_amount,0)),0)
            from public.zynth_zpa_earnings e where e.zpa_id=u.id
              and e.status='available' and e.withdrawn_amount<e.amount) available,
          (select coalesce(sum(e.amount),0) from public.zynth_zpa_earnings e
            where e.zpa_id=u.id and e.status='pending') pending,
          (select coalesce(sum(e.amount),0) from public.zynth_zpa_earnings e
            where e.zpa_id=u.id and e.status='qualifying') qualifying,
          (select coalesce(sum(e.amount),0) from public.zynth_zpa_earnings e
            where e.zpa_id=u.id and e.status not in ('failed','reversed')) total_earned,
          (select coalesce(sum((x.value->>'amount')::numeric),0)
            from public.withdrawal_requests w
            cross join lateral jsonb_array_elements(coalesce(w.metadata->'zpa_allocations','[]'::jsonb)) as x(value)
            where w.user_id=u.id and w.status='paid') total_paid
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
$function$
;

CREATE OR REPLACE FUNCTION public.zynth_zpa_dashboard(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.zynth_zpa_settings%rowtype; v_code text;
begin
  if auth.uid() is null or auth.uid()<>p_user_id
     or not public.zynth_has_role(p_user_id,'zpa') then raise exception 'ZPA_ACCESS_REQUIRED'; end if;
  perform public.zynth_process_zpa();
  select * into s from public.zynth_zpa_settings where id='00000000-0000-0000-0000-000000000001';
  select public.zynth_get_or_create_zpa_code(p_user_id) into v_code;
  return jsonb_build_object(
    'enabled',s.enabled,
    'settings',jsonb_build_object('qualification_period_days',s.qualification_period_days,
      'settlement_period_days',s.settlement_period_days,'capital_incentive_rate',s.capital_incentive_rate,
      'minimum_qualifying_investment',s.minimum_qualifying_investment,'timezone',s.timezone),
    'code',v_code,'link','/login?mode=signup&zpa='||v_code,
    'qualified_investors',(select count(*) from public.zynth_zpa_acquisitions a
      where a.zpa_id=p_user_id and a.status='qualified'),
    'qualified_capital',(select coalesce(sum(first_investment_amount),0)
      from public.zynth_zpa_acquisitions a where a.zpa_id=p_user_id and a.status='qualified'),
    'available',(select coalesce(sum(greatest(e.amount-e.withdrawn_amount,0)),0)
      from public.zynth_zpa_earnings e where e.zpa_id=p_user_id and e.status='available'
        and e.withdrawn_amount<e.amount),
    'qualifying',(select coalesce(sum(amount),0) from public.zynth_zpa_earnings e
      where e.zpa_id=p_user_id and e.status='qualifying'),
    'pending',(select coalesce(sum(amount),0) from public.zynth_zpa_earnings e
      where e.zpa_id=p_user_id and e.status='pending'),
    'capital_incentives_earned',(select coalesce(sum(amount),0) from public.zynth_zpa_earnings e
      where e.zpa_id=p_user_id and e.earning_type='capital_incentive'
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
$function$
;
