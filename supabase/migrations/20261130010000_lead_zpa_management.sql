-- Lead ZPA management: automatic balanced assignment, private team views, and audited admin controls.
-- Existing ZPA investor attribution, acquisition, and earnings ledgers remain unchanged.

insert into public.zynth_roles(key,name,description,icon,color,assignment_policy,is_system,is_active,sort_order)
values ('lead_zpa','Lead ZPA','Leads and supports an Admin-assigned team of ZYNTH Partner Agents.','users','gold','admin',true,true,45)
on conflict (key) do update
set name=excluded.name, description=excluded.description, assignment_policy='admin', is_system=true, is_active=true, sort_order=excluded.sort_order, updated_at=now();

insert into public.zynth_permissions(key,name,description,category,is_system,is_active)
values ('lead_zpa.dashboard','Access Lead ZPA Command Centre','View the performance of ZPAs assigned to the current Lead ZPA.','lead_zpa',true,true)
on conflict (key) do update
set name=excluded.name,description=excluded.description,category=excluded.category,is_active=true;

insert into public.zynth_role_permissions(role_id,permission_id)
select r.id,p.id from public.zynth_roles r cross join public.zynth_permissions p
where r.key='lead_zpa' and p.key='lead_zpa.dashboard'
on conflict do nothing;

create table if not exists public.zynth_zpa_lead_assignments (
  id uuid primary key default gen_random_uuid(),
  zpa_id uuid not null references public.users(id) on delete restrict,
  lead_zpa_id uuid references public.users(id) on delete restrict,
  status text not null default 'unassigned'
    check (status in ('active','unassigned','reassigned','ended')),
  assigned_by uuid references public.users(id) on delete set null,
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint zynth_zpa_lead_assignment_not_self check (lead_zpa_id is null or zpa_id <> lead_zpa_id),
  constraint zynth_zpa_lead_assignment_state check (
    (status='active' and lead_zpa_id is not null) or
    (status='unassigned' and lead_zpa_id is null) or
    status in ('reassigned','ended')
  )
);

create unique index if not exists zynth_zpa_lead_one_active_assignment
  on public.zynth_zpa_lead_assignments(zpa_id) where status='active';
create unique index if not exists zynth_zpa_lead_one_unassigned_record
  on public.zynth_zpa_lead_assignments(zpa_id) where status='unassigned';
create index if not exists zynth_zpa_lead_team_lookup
  on public.zynth_zpa_lead_assignments(lead_zpa_id,status,assigned_at desc);
create index if not exists zynth_zpa_lead_history_lookup
  on public.zynth_zpa_lead_assignments(zpa_id,created_at desc);

alter table public.zynth_zpa_lead_assignments enable row level security;
revoke all on public.zynth_zpa_lead_assignments from anon,authenticated;
drop policy if exists "zpa lead assignments deny direct" on public.zynth_zpa_lead_assignments;
create policy "zpa lead assignments deny direct"
  on public.zynth_zpa_lead_assignments for all to authenticated
  using (false) with check (false);

create or replace function public.zynth_zpa_lead_assign_one(
  p_zpa_id uuid,
  p_actor_id uuid,
  p_reason text default 'Automatic workload-balanced assignment'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_lead_id uuid;
  v_assignment_id uuid;
  v_existing_lead uuid;
  v_zpa_name text;
  v_lead_name text;
begin
  perform pg_advisory_xact_lock(74120511, 1);

  if not exists (
    select 1 from public.zynth_user_roles ur
    join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=p_zpa_id and r.key='zpa' and ur.is_active
      and r.is_active and (ur.expires_at is null or ur.expires_at>now())
  ) then
    update public.zynth_zpa_lead_assignments
    set status='ended', ended_at=now(), reason='ZPA role removed', updated_at=now()
    where zpa_id=p_zpa_id and status in ('active','unassigned');
    return null;
  end if;

  if not exists (
    select 1 from public.users u where u.id=p_zpa_id and u.account_status='active'
  ) then
    update public.zynth_zpa_lead_assignments
    set status='ended', ended_at=now(), reason='ZPA account is not active', updated_at=now()
    where zpa_id=p_zpa_id and status in ('active','unassigned');
    return null;
  end if;

  if exists (
    select 1 from public.zynth_user_roles ur
    join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=p_zpa_id and r.key='lead_zpa' and ur.is_active
      and r.is_active and (ur.expires_at is null or ur.expires_at>now())
  ) then
    update public.zynth_zpa_lead_assignments
    set status='ended', ended_at=now(), reason='Promoted to Lead ZPA', updated_at=now()
    where zpa_id=p_zpa_id and status in ('active','unassigned');
    return null;
  end if;

  select lead_zpa_id into v_existing_lead
  from public.zynth_zpa_lead_assignments
  where zpa_id=p_zpa_id and status='active'
  order by assigned_at desc limit 1;

  if v_existing_lead is not null then
    return v_existing_lead;
  end if;

  select lead_user.id into v_lead_id
  from public.users lead_user
  where lead_user.account_status='active'
    and lead_user.id<>p_zpa_id
    and exists (
      select 1 from public.zynth_user_roles lur
      join public.zynth_roles lr on lr.id=lur.role_id
      where lur.user_id=lead_user.id and lr.key='lead_zpa'
        and lur.is_active and lr.is_active
        and (lur.expires_at is null or lur.expires_at>now())
    )
    and exists (
      select 1 from public.zynth_user_roles zur
      join public.zynth_roles zr on zr.id=zur.role_id
      where zur.user_id=lead_user.id and zr.key='zpa'
        and zur.is_active and zr.is_active
        and (zur.expires_at is null or zur.expires_at>now())
    )
  order by (
    select count(*) from public.zynth_zpa_lead_assignments a
    where a.lead_zpa_id=lead_user.id and a.status='active'
  ) asc, random()
  limit 1;

  if v_lead_id is null then
    insert into public.zynth_zpa_lead_assignments(
      zpa_id,lead_zpa_id,status,assigned_by,reason
    ) values (
      p_zpa_id,null,'unassigned',p_actor_id,'Waiting for an eligible Lead ZPA'
    )
    on conflict (zpa_id) where status='unassigned'
    do update set updated_at=now(), reason='Waiting for an eligible Lead ZPA';
    return null;
  end if;

  update public.zynth_zpa_lead_assignments
  set lead_zpa_id=v_lead_id,status='active',assigned_by=p_actor_id,
      assigned_at=now(),ended_at=null,reason=coalesce(p_reason,'Automatic assignment'),
      updated_at=now()
  where zpa_id=p_zpa_id and status='unassigned'
  returning id into v_assignment_id;

  if v_assignment_id is null then
    insert into public.zynth_zpa_lead_assignments(
      zpa_id,lead_zpa_id,status,assigned_by,reason
    ) values (
      p_zpa_id,v_lead_id,'active',p_actor_id,coalesce(p_reason,'Automatic assignment')
    )
    returning id into v_assignment_id;
  end if;

  select full_name into v_zpa_name from public.users where id=p_zpa_id;
  select full_name into v_lead_name from public.users where id=v_lead_id;

  insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
  values(p_actor_id,'zpa.lead_assigned','zpa_lead_assignment',v_assignment_id,
    jsonb_build_object('zpa_id',p_zpa_id,'lead_zpa_id',v_lead_id,'reason',coalesce(p_reason,'Automatic assignment')));

  perform public.zynth_emit_notification(
    p_zpa_id,'zpa.lead_assigned',
    jsonb_build_object('lead_zpa_id',v_lead_id,'lead_zpa_name',coalesce(v_lead_name,'Lead ZPA')),
    'Your Lead ZPA has been assigned',
    coalesce(v_lead_name,'Your Lead ZPA')||' is now your team leader. Their ZYNTH Lead ZPA ID is available on your ZPA dashboard.',
    'activity'
  );

  perform public.zynth_emit_notification(
    v_lead_id,'lead_zpa.member_assigned',
    jsonb_build_object('zpa_id',p_zpa_id,'zpa_name',coalesce(v_zpa_name,'ZPA')),
    'A ZPA joined your team',
    coalesce(v_zpa_name,'A ZPA')||' has been automatically assigned to your team.',
    'activity'
  );

  return v_lead_id;
end;
$function$;

create or replace function public.zynth_zpa_lead_fill_unassigned(p_actor_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare v_zpa_id uuid; v_assigned integer:=0; v_lead_id uuid;
begin
  perform pg_advisory_xact_lock(74120511, 1);
  for v_zpa_id in
    select a.zpa_id from public.zynth_zpa_lead_assignments a
    where a.status='unassigned'
    order by a.assigned_at,a.created_at
  loop
    v_lead_id:=public.zynth_zpa_lead_assign_one(v_zpa_id,p_actor_id,'Assigned when a Lead ZPA became available');
    if v_lead_id is not null then v_assigned:=v_assigned+1; end if;
  end loop;
  return v_assigned;
end;
$function$;

create or replace function public.zynth_zpa_lead_reassign_team(
  p_lead_zpa_id uuid,
  p_actor_id uuid,
  p_reason text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare v_zpa_id uuid; v_count integer:=0;
begin
  perform pg_advisory_xact_lock(74120511, 1);
  for v_zpa_id in
    select a.zpa_id from public.zynth_zpa_lead_assignments a
    where a.lead_zpa_id=p_lead_zpa_id and a.status='active'
    order by a.assigned_at
    for update
  loop
    update public.zynth_zpa_lead_assignments
    set status='reassigned',ended_at=now(),reason=p_reason,updated_at=now()
    where zpa_id=v_zpa_id and status='active';
    perform public.zynth_zpa_lead_assign_one(v_zpa_id,p_actor_id,p_reason);
    v_count:=v_count+1;
  end loop;
  return v_count;
end;
$function$;

create or replace function public.zynth_zpa_lead_on_role_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare v_role_key text;
begin
  select r.key into v_role_key from public.zynth_roles r where r.id=new.role_id;
  if v_role_key in ('zpa','lead_zpa') then
    perform public.zynth_zpa_lead_assign_one(new.user_id,new.assigned_by,'Automatic assignment after role approval');
    perform public.zynth_zpa_lead_fill_unassigned(new.assigned_by);
  end if;
  return new;
end;
$function$;

create or replace function public.zynth_zpa_lead_after_role_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare v_role_key text;
begin
  select r.key into v_role_key from public.zynth_roles r where r.id=old.role_id;

  if v_role_key='lead_zpa' and not exists (
    select 1 from public.zynth_user_roles ur
    join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=old.user_id and r.key='lead_zpa' and ur.is_active
      and r.is_active and (ur.expires_at is null or ur.expires_at>now())
  ) then
    perform public.zynth_zpa_lead_reassign_team(old.user_id,auth.uid(),'Lead ZPA role removed; team reassigned');
    perform public.zynth_zpa_lead_assign_one(old.user_id,auth.uid(),'Lead ZPA role removed; returned to the ZPA network');
  elsif v_role_key='zpa' and not exists (
    select 1 from public.zynth_user_roles ur
    join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=old.user_id and r.key='zpa' and ur.is_active
      and r.is_active and (ur.expires_at is null or ur.expires_at>now())
  ) then
    update public.zynth_zpa_lead_assignments
    set status='ended',ended_at=now(),reason='ZPA role removed',updated_at=now()
    where zpa_id=old.user_id and status in ('active','unassigned');
  end if;
  return old;
end;
$function$;

create or replace function public.zynth_zpa_lead_on_account_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare v_is_lead boolean; v_is_zpa boolean;
begin
  if old.account_status is not distinct from new.account_status then return new; end if;

  select exists (
    select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=new.id and r.key='lead_zpa' and ur.is_active and r.is_active
      and (ur.expires_at is null or ur.expires_at>now())
  ) into v_is_lead;

  select exists (
    select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=new.id and r.key='zpa' and ur.is_active and r.is_active
      and (ur.expires_at is null or ur.expires_at>now())
  ) into v_is_zpa;

  if new.account_status<>'active' then
    if v_is_lead then
      perform public.zynth_zpa_lead_reassign_team(new.id,null,'Lead ZPA account is not active; team reassigned');
    end if;
    if v_is_zpa then
      update public.zynth_zpa_lead_assignments
      set status='ended',ended_at=now(),reason='ZPA account is not active',updated_at=now()
      where zpa_id=new.id and status in ('active','unassigned');
    end if;
  elsif new.account_status='active' and v_is_zpa and not v_is_lead then
    perform public.zynth_zpa_lead_assign_one(new.id,null,'Automatic assignment after account reactivation');
  elsif new.account_status='active' and v_is_lead then
    perform public.zynth_zpa_lead_fill_unassigned(null);
  end if;
  return new;
end;
$function$;

create or replace function public.zynth_zpa_lead_validate_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare v_role_key text;
begin
  select r.key into v_role_key from public.zynth_roles r where r.id=new.role_id;
  if v_role_key='lead_zpa' and not exists (
    select 1 from public.zynth_user_roles ur
    join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=new.user_id and r.key='zpa' and ur.is_active
      and r.is_active and (ur.expires_at is null or ur.expires_at>now())
  ) then
    raise exception 'LEAD_ZPA_REQUIRES_ZPA_ROLE';
  end if;
  if v_role_key='lead_zpa' and exists (
    select 1 from public.zynth_user_roles ur
    join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=new.user_id and r.key='admin' and ur.is_active
      and r.is_active and (ur.expires_at is null or ur.expires_at>now())
  ) then
    raise exception 'ADMIN_CANNOT_BE_LEAD_ZPA';
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_zynth_zpa_lead_validate_role on public.zynth_user_roles;
create constraint trigger trg_zynth_zpa_lead_validate_role
after insert or update on public.zynth_user_roles
deferrable initially deferred
for each row execute function public.zynth_zpa_lead_validate_role();

drop trigger if exists trg_zynth_zpa_lead_role_insert on public.zynth_user_roles;
create trigger trg_zynth_zpa_lead_role_insert
after insert on public.zynth_user_roles
for each row execute function public.zynth_zpa_lead_on_role_insert();

drop trigger if exists trg_zynth_zpa_lead_role_cleanup on public.zynth_user_roles;
create constraint trigger trg_zynth_zpa_lead_role_cleanup
after delete on public.zynth_user_roles
deferrable initially deferred
for each row execute function public.zynth_zpa_lead_after_role_delete();

drop trigger if exists trg_zynth_zpa_lead_account_status on public.users;
create trigger trg_zynth_zpa_lead_account_status
after update of account_status on public.users
for each row execute function public.zynth_zpa_lead_on_account_status_change();

-- Preserve existing ZPAs as unassigned until a Lead ZPA is appointed.
insert into public.zynth_zpa_lead_assignments(zpa_id,lead_zpa_id,status,reason)
select u.id,null,'unassigned','Waiting for an eligible Lead ZPA'
from public.users u
where u.account_status='active'
  and exists (
    select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=u.id and r.key='zpa' and ur.is_active and r.is_active
      and (ur.expires_at is null or ur.expires_at>now())
  )
  and not exists (
    select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=u.id and r.key='lead_zpa' and ur.is_active and r.is_active
      and (ur.expires_at is null or ur.expires_at>now())
  )
  and not exists (
    select 1 from public.zynth_zpa_lead_assignments a
    where a.zpa_id=u.id and a.status in ('active','unassigned')
  )
on conflict (zpa_id) where status='unassigned' do nothing;

create or replace function public.zynth_zpa_lead_summary(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or auth.uid()<>p_user_id or not public.zynth_has_role(p_user_id,'zpa') then
    raise exception 'ZPA_ACCESS_REQUIRED';
  end if;

  return (
    select jsonb_build_object(
      'id',l.id,
      'name',coalesce(l.full_name,'Lead ZPA'),
      'code',c.code,
      'assigned_at',a.assigned_at,
      'status',l.account_status
    )
    from public.zynth_zpa_lead_assignments a
    join public.users l on l.id=a.lead_zpa_id
    left join public.zynth_zpa_codes c on c.zpa_id=l.id and c.active=true
    where a.zpa_id=p_user_id and a.status='active'
    order by a.assigned_at desc
    limit 1
  );
end;
$function$;

create or replace function public.zynth_lead_zpa_dashboard(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_cycle date; v_timezone text;
begin
  if auth.uid() is null or auth.uid()<>p_user_id or not exists (
    select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=p_user_id and r.key='lead_zpa' and ur.is_active and r.is_active
      and (ur.expires_at is null or ur.expires_at>now())
  ) then
    raise exception 'LEAD_ZPA_ACCESS_REQUIRED';
  end if;

  select coalesce(s.timezone,'Africa/Lagos') into v_timezone
  from public.zynth_zpa_settings s
  where s.id='00000000-0000-0000-0000-000000000001';
  v_timezone:=coalesce(v_timezone,'Africa/Lagos');
  v_cycle:=(date_trunc('month',now() at time zone v_timezone))::date;

  return jsonb_build_object(
    'profile',(
      select jsonb_build_object(
        'id',u.id,'name',coalesce(u.full_name,'Lead ZPA'),
        'code',(select c.code from public.zynth_zpa_codes c where c.zpa_id=u.id and c.active=true limit 1),
        'appointed_at',(select min(ur.assigned_at) from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id where ur.user_id=u.id and r.key='lead_zpa' and ur.is_active)
      ) from public.users u where u.id=p_user_id
    ),
    'overview',jsonb_build_object(
      'team_size',(select count(*) from public.zynth_zpa_lead_assignments a where a.lead_zpa_id=p_user_id and a.status='active'),
      'active_zpas',(select count(*) from public.zynth_zpa_lead_assignments a join public.users u on u.id=a.zpa_id where a.lead_zpa_id=p_user_id and a.status='active' and u.account_status='active'),
      'qualified_investors',(select count(*) from public.zynth_zpa_acquisitions a join public.zynth_zpa_lead_assignments la on la.zpa_id=a.zpa_id and la.lead_zpa_id=p_user_id and la.status='active' where a.status='qualified' and a.cycle_month=v_cycle),
      'qualifying_investors',(select count(*) from public.zynth_zpa_acquisitions a join public.zynth_zpa_lead_assignments la on la.zpa_id=a.zpa_id and la.lead_zpa_id=p_user_id and la.status='active' where a.status='qualifying'),
      'awaiting_investment',(select count(*) from public.zynth_zpa_acquisitions a join public.zynth_zpa_lead_assignments la on la.zpa_id=a.zpa_id and la.lead_zpa_id=p_user_id and la.status='active' where a.status='awaiting_investment'),
      'qualified_capital',(select coalesce(sum(a.first_investment_amount),0) from public.zynth_zpa_acquisitions a join public.zynth_zpa_lead_assignments la on la.zpa_id=a.zpa_id and la.lead_zpa_id=p_user_id and la.status='active' where a.status='qualified')
    ),
    'team',(
      select coalesce(jsonb_agg(x order by x.qualified_count desc,x.name),'[]'::jsonb)
      from (
        select
          u.id,u.full_name as name,u.account_status,
          (select c.code from public.zynth_zpa_codes c where c.zpa_id=u.id and c.active=true limit 1) as code,
          la.assigned_at,
          (select count(*) from public.zynth_zpa_acquisitions a where a.zpa_id=u.id and a.status='qualified' and a.cycle_month=v_cycle) as qualified_count,
          (select count(*) from public.zynth_zpa_acquisitions a where a.zpa_id=u.id and a.status='qualifying') as qualifying_count,
          (select count(*) from public.zynth_zpa_acquisitions a where a.zpa_id=u.id and a.status='awaiting_investment') as awaiting_investment_count,
          (select coalesce(sum(a.first_investment_amount),0) from public.zynth_zpa_acquisitions a where a.zpa_id=u.id and a.status='qualified') as qualified_capital,
          (select max(a.attributed_at) from public.zynth_zpa_acquisitions a where a.zpa_id=u.id) as last_activity
        from public.zynth_zpa_lead_assignments la
        join public.users u on u.id=la.zpa_id
        where la.lead_zpa_id=p_user_id and la.status='active'
        order by la.assigned_at desc
        limit 250
      ) x
    ),
    'cycle_month',v_cycle
  );
end;
$function$;

create or replace function public.zynth_admin_lead_zpa_dashboard(p_admin_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or auth.uid()<>p_admin_id or not public.zynth_has_role(p_admin_id,'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;

  return jsonb_build_object(
    'overview',jsonb_build_object(
      'lead_count',(
        select count(*) from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
        join public.users u on u.id=ur.user_id
        where r.key='lead_zpa' and ur.is_active and r.is_active
          and (ur.expires_at is null or ur.expires_at>now()) and u.account_status='active'
      ),
      'assigned_zpas',(select count(*) from public.zynth_zpa_lead_assignments a where a.status='active'),
      'unassigned_zpas',(select count(*) from public.zynth_zpa_lead_assignments a where a.status='unassigned'),
      'qualified_investors',(
        select count(*) from public.zynth_zpa_acquisitions a
        join public.zynth_zpa_lead_assignments la on la.zpa_id=a.zpa_id and la.status='active'
        where a.status='qualified' and a.cycle_month=(date_trunc('month',now() at time zone 'Africa/Lagos'))::date
      ),
      'qualified_capital',(
        select coalesce(sum(a.first_investment_amount),0) from public.zynth_zpa_acquisitions a
        join public.zynth_zpa_lead_assignments la on la.zpa_id=a.zpa_id and la.status='active'
        where a.status='qualified'
      )
    ),
    'leads',(
      select coalesce(jsonb_agg(x order by x.team_size desc,x.name),'[]'::jsonb)
      from (
        select u.id,u.full_name as name,u.account_status,
          (select c.code from public.zynth_zpa_codes c where c.zpa_id=u.id and c.active=true limit 1) as code,
          (select min(ur.assigned_at) from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id where ur.user_id=u.id and r.key='lead_zpa' and ur.is_active) as appointed_at,
          (select count(*) from public.zynth_zpa_lead_assignments a where a.lead_zpa_id=u.id and a.status='active') as team_size,
          (select count(*) from public.zynth_zpa_acquisitions a join public.zynth_zpa_lead_assignments la on la.zpa_id=a.zpa_id and la.lead_zpa_id=u.id and la.status='active' where a.status='qualified' and a.cycle_month=(date_trunc('month',now() at time zone 'Africa/Lagos'))::date) as qualified_count,
          (select count(*) from public.zynth_zpa_acquisitions a join public.zynth_zpa_lead_assignments la on la.zpa_id=a.zpa_id and la.lead_zpa_id=u.id and la.status='active' where a.status='qualifying') as qualifying_count,
          (select coalesce(sum(a.first_investment_amount),0) from public.zynth_zpa_acquisitions a join public.zynth_zpa_lead_assignments la on la.zpa_id=a.zpa_id and la.lead_zpa_id=u.id and la.status='active' where a.status='qualified') as qualified_capital
        from public.users u
        where exists (
          select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
          where ur.user_id=u.id and r.key='lead_zpa' and ur.is_active and r.is_active
            and (ur.expires_at is null or ur.expires_at>now())
        )
        limit 250
      ) x
    ),
    'zpas',(
      select coalesce(jsonb_agg(x order by x.name),'[]'::jsonb)
      from (
        select u.id,u.full_name as name,u.account_status,
          (select c.code from public.zynth_zpa_codes c where c.zpa_id=u.id and c.active=true limit 1) as code,
          a.lead_zpa_id,l.full_name as lead_name,a.status as assignment_status,a.assigned_at,
          (select count(*) from public.zynth_zpa_acquisitions ac where ac.zpa_id=u.id and ac.status='qualified' and ac.cycle_month=(date_trunc('month',now() at time zone 'Africa/Lagos'))::date) as qualified_count,
          (select count(*) from public.zynth_zpa_acquisitions ac where ac.zpa_id=u.id and ac.status='qualifying') as qualifying_count,
          (select coalesce(sum(ac.first_investment_amount),0) from public.zynth_zpa_acquisitions ac where ac.zpa_id=u.id and ac.status='qualified') as qualified_capital,
          (select max(ac.attributed_at) from public.zynth_zpa_acquisitions ac where ac.zpa_id=u.id) as last_activity
        from public.users u
        left join lateral (
          select la.lead_zpa_id,la.status,la.assigned_at
          from public.zynth_zpa_lead_assignments la
          where la.zpa_id=u.id and la.status in ('active','unassigned')
          order by la.assigned_at desc limit 1
        ) a on true
        left join public.users l on l.id=a.lead_zpa_id
        where exists (
          select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
          where ur.user_id=u.id and r.key='zpa' and ur.is_active and r.is_active
            and (ur.expires_at is null or ur.expires_at>now())
        )
        limit 500
      ) x
    ),
    'recent_assignments',(
      select coalesce(jsonb_agg(x order by x.created_at desc),'[]'::jsonb)
      from (
        select a.id,a.zpa_id,zu.full_name as zpa_name,
          a.lead_zpa_id,lu.full_name as lead_name,a.status,a.reason,a.assigned_at,a.ended_at,a.created_at
        from public.zynth_zpa_lead_assignments a
        join public.users zu on zu.id=a.zpa_id
        left join public.users lu on lu.id=a.lead_zpa_id
        order by a.created_at desc limit 100
      ) x
    )
  );
end;
$function$;

create or replace function public.zynth_admin_lead_zpa_appoint(p_admin_id uuid,p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_roles text[];
begin
  if auth.uid() is null or auth.uid()<>p_admin_id or not public.zynth_has_role(p_admin_id,'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  if not exists(select 1 from public.users where id=p_user_id and account_status='active') then
    raise exception 'LEAD_ZPA_ACCOUNT_MUST_BE_ACTIVE';
  end if;
  if exists (
    select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=p_user_id and r.key='admin' and ur.is_active
  ) then raise exception 'ADMIN_ACCOUNT_CANNOT_BE_APPOINTED_AS_LEAD_ZPA'; end if;
  select coalesce(array_agg(r.key order by r.key),'{}'::text[]) into v_roles
  from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
  where ur.user_id=p_user_id and ur.is_active and r.is_active
    and (ur.expires_at is null or ur.expires_at>now());
  if not ('zpa'=any(v_roles)) then raise exception 'USER_MUST_ALREADY_BE_A_ZPA'; end if;
  if 'lead_zpa'=any(v_roles) then return jsonb_build_object('ok',true,'already_lead',true); end if;
  return public.zynth_admin_set_user_roles(p_admin_id,p_user_id,array_append(v_roles,'lead_zpa'));
end;
$function$;

create or replace function public.zynth_admin_lead_zpa_revoke(p_admin_id uuid,p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_roles text[];
begin
  if auth.uid() is null or auth.uid()<>p_admin_id or not public.zynth_has_role(p_admin_id,'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  select coalesce(array_agg(r.key order by r.key),'{}'::text[]) into v_roles
  from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
  where ur.user_id=p_user_id and ur.is_active and r.is_active
    and (ur.expires_at is null or ur.expires_at>now())
    and r.key<>'lead_zpa';
  if not exists (
    select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=p_user_id and r.key='lead_zpa' and ur.is_active
  ) then raise exception 'USER_IS_NOT_A_LEAD_ZPA'; end if;
  if not ('zpa'=any(v_roles)) then raise exception 'LEAD_ZPA_MUST_RETAIN_ZPA_ROLE'; end if;
  return public.zynth_admin_set_user_roles(p_admin_id,p_user_id,v_roles);
end;
$function$;

create or replace function public.zynth_admin_lead_zpa_reassign(
  p_admin_id uuid,
  p_zpa_id uuid,
  p_lead_zpa_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_old_lead uuid; v_assignment_id uuid;
begin
  if auth.uid() is null or auth.uid()<>p_admin_id or not public.zynth_has_role(p_admin_id,'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  if p_zpa_id=p_lead_zpa_id then raise exception 'SELF_ASSIGNMENT_NOT_ALLOWED'; end if;
  if not exists (
    select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
    join public.users u on u.id=ur.user_id
    where ur.user_id=p_zpa_id and r.key='zpa' and ur.is_active and r.is_active
      and (ur.expires_at is null or ur.expires_at>now()) and u.account_status='active'
  ) then raise exception 'TARGET_USER_IS_NOT_AN_ACTIVE_ZPA'; end if;
  if exists (
    select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=p_zpa_id and r.key='lead_zpa' and ur.is_active and r.is_active
      and (ur.expires_at is null or ur.expires_at>now())
  ) then raise exception 'LEAD_ZPA_CANNOT_BE_ASSIGNED_TO_ANOTHER_LEAD'; end if;
  if not exists (
    select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
    join public.users u on u.id=ur.user_id
    where ur.user_id=p_lead_zpa_id and r.key='lead_zpa' and ur.is_active and r.is_active
      and (ur.expires_at is null or ur.expires_at>now()) and u.account_status='active'
  ) then raise exception 'TARGET_LEAD_ZPA_IS_NOT_ACTIVE'; end if;

  perform pg_advisory_xact_lock(74120511, 1);
  select lead_zpa_id into v_old_lead from public.zynth_zpa_lead_assignments
  where zpa_id=p_zpa_id and status='active' order by assigned_at desc limit 1;
  if v_old_lead=p_lead_zpa_id then
    return jsonb_build_object('ok',true,'unchanged',true,'lead_zpa_id',p_lead_zpa_id);
  end if;

  update public.zynth_zpa_lead_assignments
  set status='reassigned',ended_at=now(),reason='Manually reassigned by Admin',updated_at=now()
  where zpa_id=p_zpa_id and status='active';

  update public.zynth_zpa_lead_assignments
  set status='ended',ended_at=now(),reason='Replaced by manual assignment',updated_at=now()
  where zpa_id=p_zpa_id and status='unassigned';

  insert into public.zynth_zpa_lead_assignments(zpa_id,lead_zpa_id,status,assigned_by,reason)
  values(p_zpa_id,p_lead_zpa_id,'active',p_admin_id,'Manually assigned by Admin')
  returning id into v_assignment_id;

  insert into public.audit_logs(actor_user_id,action,target_type,target_id,metadata)
  values(p_admin_id,'zpa.lead_reassigned','zpa_lead_assignment',v_assignment_id,
    jsonb_build_object('zpa_id',p_zpa_id,'previous_lead_zpa_id',v_old_lead,'new_lead_zpa_id',p_lead_zpa_id));

  perform public.zynth_emit_notification(
    p_zpa_id,'zpa.lead_reassigned',
    jsonb_build_object('lead_zpa_id',p_lead_zpa_id),
    'Your Lead ZPA assignment changed',
    'An administrator has updated your Lead ZPA assignment. Your new team leader is available on your ZPA dashboard.',
    'activity'
  );
  perform public.zynth_emit_notification(
    p_lead_zpa_id,'lead_zpa.member_assigned',
    jsonb_build_object('zpa_id',p_zpa_id),
    'A ZPA joined your team',
    'An administrator assigned a ZPA to your team.',
    'activity'
  );

  return jsonb_build_object('ok',true,'assignment_id',v_assignment_id,'lead_zpa_id',p_lead_zpa_id);
end;
$function$;

-- Repair the admin ZPA directory's role lookup: the hardened self-only role helper
-- intentionally cannot be used to inspect other users from an Admin RPC.
create or replace function public.zynth_admin_zpa_dashboard(p_admin_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare s public.zynth_zpa_settings%rowtype;
begin
  if auth.uid() is null or auth.uid()<>p_admin_id or not public.zynth_has_role(p_admin_id,'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  select * into s from public.zynth_zpa_settings where id='00000000-0000-0000-0000-000000000001';
  perform public.zynth_process_zpa();
  return jsonb_build_object(
    'settings',to_jsonb(s),
    'milestones',(select coalesce(jsonb_agg(to_jsonb(m) order by m.threshold),'[]'::jsonb) from public.zynth_zpa_milestones m where m.is_active),
    'zpas',(select coalesce(jsonb_agg(x order by x.qualified_count desc,x.full_name),'[]'::jsonb) from (
      select u.id,u.full_name,u.email,u.account_status,
        (select c.code from public.zynth_zpa_codes c where c.zpa_id=u.id and c.active=true limit 1) zpa_code,
        (select count(*) from public.zynth_zpa_acquisitions a where a.zpa_id=u.id and a.status='qualified' and a.cycle_month=(date_trunc('month',now() at time zone s.timezone))::date) qualified_count,
        (select coalesce(sum(a.first_investment_amount),0) from public.zynth_zpa_acquisitions a where a.zpa_id=u.id and a.status='qualified') capital_acquired,
        (select coalesce(sum(e.amount),0) from public.zynth_zpa_earnings e where e.zpa_id=u.id and e.status='available') available,
        (select coalesce(sum(e.amount),0) from public.zynth_zpa_earnings e where e.zpa_id=u.id and e.status='pending') pending,
        (select coalesce(sum(e.amount),0) from public.zynth_zpa_earnings e where e.zpa_id=u.id and e.status='month_end_withheld') month_end_withheld,
        (select coalesce(sum(e.amount),0) from public.zynth_zpa_earnings e where e.zpa_id=u.id) total_earned
      from public.users u
      where exists (
        select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
        where ur.user_id=u.id and r.key='zpa' and ur.is_active and r.is_active
          and (ur.expires_at is null or ur.expires_at>now())
      )
    ) x),
    'recent_earnings',(select coalesce(jsonb_agg(x order by x.created_at desc),'[]'::jsonb) from (
      select e.*,coalesce(u.full_name,'ZPA') zpa_name,coalesce(iu.full_name,'Investor') investor_name
      from public.zynth_zpa_earnings e join public.users u on u.id=e.zpa_id
      left join public.users iu on iu.id=e.investor_id
      order by e.created_at desc limit 100
    ) x)
  );
end;
$function$;

create or replace function public.zynth_admin_zpa_detail(p_admin_id uuid,p_zpa_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or auth.uid()<>p_admin_id or not public.zynth_has_role(p_admin_id,'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  if not exists (
    select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=p_zpa_id and r.key='zpa' and ur.is_active and r.is_active
      and (ur.expires_at is null or ur.expires_at>now())
  ) then raise exception 'USER_IS_NOT_ZPA'; end if;
  return jsonb_build_object(
    'profile',(select jsonb_build_object('id',u.id,'name',u.full_name,'email',u.email,'status',u.account_status,'appointed_at',(select min(assigned_at) from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id where ur.user_id=u.id and r.key='zpa')) from public.users u where u.id=p_zpa_id),
    'acquisitions',(select coalesce(jsonb_agg(x order by x.attributed_at desc),'[]'::jsonb) from (select a.*,coalesce(u.full_name,'Investor') investor_name from public.zynth_zpa_acquisitions a join public.users u on u.id=a.investor_id where a.zpa_id=p_zpa_id limit 200) x),
    'earnings',(select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at desc),'[]'::jsonb) from public.zynth_zpa_earnings e where e.zpa_id=p_zpa_id limit 200),
    'withdrawals',(select coalesce(jsonb_agg(to_jsonb(w) order by w.created_at desc),'[]'::jsonb) from public.withdrawal_requests w where w.user_id=p_zpa_id limit 100)
  );
end;
$function$;

revoke all on function public.zynth_zpa_lead_assign_one(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.zynth_zpa_lead_fill_unassigned(uuid) from public,anon,authenticated;
revoke all on function public.zynth_zpa_lead_reassign_team(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.zynth_zpa_lead_on_role_insert() from public,anon,authenticated;
revoke all on function public.zynth_zpa_lead_validate_role() from public,anon,authenticated;
revoke all on function public.zynth_zpa_lead_after_role_delete() from public,anon,authenticated;
revoke all on function public.zynth_zpa_lead_on_account_status_change() from public,anon,authenticated;

revoke all on function public.zynth_zpa_lead_summary(uuid) from public,anon,authenticated;
revoke all on function public.zynth_lead_zpa_dashboard(uuid) from public,anon,authenticated;
revoke all on function public.zynth_admin_lead_zpa_dashboard(uuid) from public,anon,authenticated;
revoke all on function public.zynth_admin_lead_zpa_appoint(uuid,uuid) from public,anon,authenticated;
revoke all on function public.zynth_admin_lead_zpa_revoke(uuid,uuid) from public,anon,authenticated;
revoke all on function public.zynth_admin_lead_zpa_reassign(uuid,uuid,uuid) from public,anon,authenticated;

grant execute on function public.zynth_zpa_lead_summary(uuid) to authenticated;
grant execute on function public.zynth_lead_zpa_dashboard(uuid) to authenticated;
grant execute on function public.zynth_admin_lead_zpa_dashboard(uuid) to authenticated;
grant execute on function public.zynth_admin_lead_zpa_appoint(uuid,uuid) to authenticated;
grant execute on function public.zynth_admin_lead_zpa_revoke(uuid,uuid) to authenticated;
grant execute on function public.zynth_admin_lead_zpa_reassign(uuid,uuid,uuid) to authenticated;

-- Existing ordinary ZPA attribution codes, investor records, and earnings are intentionally untouched.
