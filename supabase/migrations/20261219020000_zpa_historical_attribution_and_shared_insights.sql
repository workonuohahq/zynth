-- ZPA historical attribution snapshots and shared conversion / pipeline reporting.
-- Legacy acquisitions without a provable assignment interval remain explicitly unverified.
alter table public.zynth_zpa_acquisitions
  add column if not exists attributed_lead_zpa_id uuid references public.users(id) on delete set null,
  add column if not exists attribution_assignment_id uuid references public.zynth_zpa_lead_assignments(id) on delete set null,
  add column if not exists attribution_quality text not null default 'legacy_unverified';
alter table public.zynth_zpa_acquisitions drop constraint if exists zynth_zpa_acquisitions_attribution_quality_check;
alter table public.zynth_zpa_acquisitions add constraint zynth_zpa_acquisitions_attribution_quality_check
 check (attribution_quality in ('verified_assignment','lead_personal','unassigned_at_acquisition','legacy_unverified'));
create index if not exists zynth_zpa_acq_lead_period_idx on public.zynth_zpa_acquisitions(attributed_lead_zpa_id,attributed_at desc);
create index if not exists zynth_zpa_acq_pipeline_idx on public.zynth_zpa_acquisitions(status,attributed_at desc,qualification_due_at);

create or replace function public.zynth_zpa_snapshot_acquisition_attribution()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare v_assignment_id uuid; v_lead_id uuid;
begin
 if tg_op='UPDATE' then
  if new.attributed_lead_zpa_id is distinct from old.attributed_lead_zpa_id
   or new.attribution_assignment_id is distinct from old.attribution_assignment_id
   or new.attribution_quality is distinct from old.attribution_quality then
   raise exception 'ZPA_ATTRIBUTION_SNAPSHOT_IS_IMMUTABLE';
  end if;
  return new;
 end if;
 select la.id,la.lead_zpa_id into v_assignment_id,v_lead_id
 from public.zynth_zpa_lead_assignments la
 where la.zpa_id=new.zpa_id and la.lead_zpa_id is not null
  and la.assigned_at<=new.attributed_at
  and (la.ended_at is null or la.ended_at>new.attributed_at)
 order by la.assigned_at desc limit 1;
 if v_assignment_id is not null then
  new.attribution_assignment_id:=v_assignment_id;
  new.attributed_lead_zpa_id:=v_lead_id;
  new.attribution_quality:='verified_assignment';
 elsif exists(select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
  where ur.user_id=new.zpa_id and r.key='lead_zpa' and ur.is_active and r.is_active
   and (ur.expires_at is null or ur.expires_at>new.attributed_at)) then
  new.attributed_lead_zpa_id:=new.zpa_id;
  new.attribution_assignment_id:=null;
  new.attribution_quality:='lead_personal';
 else
  new.attributed_lead_zpa_id:=null;
  new.attribution_assignment_id:=null;
  new.attribution_quality:='unassigned_at_acquisition';
 end if;
 return new;
end;
$function$;
drop trigger if exists trg_zynth_zpa_snapshot_acquisition_attribution on public.zynth_zpa_acquisitions;
create trigger trg_zynth_zpa_snapshot_acquisition_attribution
before insert or update of attributed_lead_zpa_id,attribution_assignment_id,attribution_quality
on public.zynth_zpa_acquisitions for each row
execute function public.zynth_zpa_snapshot_acquisition_attribution();

create or replace function public.zynth_zpa_reporting_insights(p_user_id uuid,p_from date default null,p_to date default null)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
 v_timezone text;
 v_from date;
 v_to date;
 v_from_at timestamptz;
 v_to_exclusive timestamptz;
 v_scope text;
begin
 select coalesce(s.timezone,'Africa/Lagos') into v_timezone from public.zynth_zpa_settings s
 where s.id='00000000-0000-0000-0000-000000000001';
 v_timezone:=coalesce(v_timezone,'Africa/Lagos');
 v_from:=coalesce(p_from,(now() at time zone v_timezone)::date-89);
 v_to:=coalesce(p_to,(now() at time zone v_timezone)::date);
 if auth.uid() is null or auth.uid()<>p_user_id then raise exception 'AUTHORIZATION_REQUIRED'; end if;
 if v_from>v_to or v_to-v_from>365 then raise exception 'INVALID_REPORTING_PERIOD'; end if;
 v_from_at:=v_from::timestamp at time zone v_timezone;
 v_to_exclusive:=(v_to+1)::timestamp at time zone v_timezone;
 if public.zynth_has_role(p_user_id,'admin') then v_scope:='admin';
 elsif public.zynth_has_role(p_user_id,'lead_zpa') then v_scope:='lead_zpa';
 elsif public.zynth_has_role(p_user_id,'zpa') then v_scope:='zpa';
 else raise exception 'ZPA_REPORTING_ACCESS_REQUIRED'; end if;
 return (
  with scoped as (
   select a.* from public.zynth_zpa_acquisitions a
   where v_scope='admin' or (v_scope='lead_zpa' and a.attributed_lead_zpa_id=p_user_id)
    or (v_scope='zpa' and a.zpa_id=p_user_id)
  ), cohort as (
   select * from scoped where attributed_at>=v_from_at and attributed_at<v_to_exclusive
  ), pipeline as (
   select count(*) filter(where status='awaiting_investment') awaiting_total,
    count(*) filter(where status='awaiting_investment' and attributed_at<now()-interval '7 days') awaiting_over_7_days,
    count(*) filter(where status='awaiting_investment' and attributed_at<now()-interval '14 days') awaiting_over_14_days,
    count(*) filter(where status='qualifying') qualifying_total,
    count(*) filter(where status='qualifying' and qualification_due_at>now() and qualification_due_at<=now()+interval '7 days') qualifying_due_7_days,
    count(*) filter(where status='qualifying' and qualification_due_at<now()) qualifying_overdue
   from scoped
  ), conversion as (
   select count(*) registered,
    count(*) filter(where first_investment_id is not null and qualifying_started_at<v_to_exclusive) invested,
    count(*) filter(where status='qualified' and qualified_at is not null and qualified_at<v_to_exclusive) qualified
   from cohort
  ), leaderboard as (
   select a.zpa_id,u.full_name name,count(*) registrations,
    count(*) filter(where a.first_investment_id is not null and a.qualifying_started_at<v_to_exclusive) invested,
    count(*) filter(where a.status='qualified' and a.qualified_at is not null and a.qualified_at<v_to_exclusive) qualified,
    max(a.attributed_at) last_acquisition_at
   from cohort a join public.users u on u.id=a.zpa_id
   where v_scope in ('admin','lead_zpa') group by a.zpa_id,u.full_name
  ), active_team as (
   select distinct la.zpa_id,u.full_name from public.zynth_zpa_lead_assignments la
   join public.users u on u.id=la.zpa_id and u.account_status='active'
   where v_scope='lead_zpa' and la.lead_zpa_id=p_user_id and la.status='active'
    and exists(select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
     where ur.user_id=la.zpa_id and r.key='zpa' and ur.is_active and r.is_active and (ur.expires_at is null or ur.expires_at>now()))
  ), lead_teams as (
   select l.id lead_id,coalesce(l.full_name,'Lead ZPA') name,
    (select count(*) from public.zynth_zpa_lead_assignments la join public.users zu on zu.id=la.zpa_id and zu.account_status='active'
     where la.lead_zpa_id=l.id and la.status='active' and exists(select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
      where ur.user_id=la.zpa_id and r.key='zpa' and ur.is_active and r.is_active and (ur.expires_at is null or ur.expires_at>now()))) team_size,
    (select count(*) from cohort c where c.attributed_lead_zpa_id=l.id) registrations,
    (select count(*) from cohort c where c.attributed_lead_zpa_id=l.id and c.first_investment_id is not null and c.qualifying_started_at<v_to_exclusive) invested,
    (select count(*) from cohort c where c.attributed_lead_zpa_id=l.id and c.status='qualified' and c.qualified_at<v_to_exclusive) qualified,
    (select count(*) from scoped c where c.attributed_lead_zpa_id=l.id and c.status='awaiting_investment' and c.attributed_at<now()-interval '14 days') awaiting_over_14_days,
    (select count(*) from public.zynth_zpa_lead_assignments la join public.users zu on zu.id=la.zpa_id and zu.account_status='active'
     where la.lead_zpa_id=l.id and la.status='active' and exists(select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
      where ur.user_id=la.zpa_id and r.key='zpa' and ur.is_active and r.is_active and (ur.expires_at is null or ur.expires_at>now()))
      and not exists(select 1 from public.zynth_zpa_acquisitions a where a.zpa_id=la.zpa_id and a.attributed_at>=now()-interval '30 days')) inactive_members
   from public.users l where v_scope='admin' and l.account_status='active'
    and exists(select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
     where ur.user_id=l.id and r.key='lead_zpa' and ur.is_active and r.is_active and (ur.expires_at is null or ur.expires_at>now()))
  )
  select jsonb_build_object(
   'scope',v_scope,'timezone',v_timezone,'period',jsonb_build_object('from',v_from,'to',v_to,'days',(v_to-v_from)+1),
   'definitions',jsonb_build_object(
    'registration_cohort','Acquisitions attributed within the selected date range, measured through the selected end date.',
    'registration_to_investment','First investment recorded by the end of the selected period divided by registrations in that cohort.',
    'investment_to_qualification','Qualified acquisitions by the end of the selected period divided by first-invested acquisitions in that cohort.',
    'team_conversion','Qualified acquisitions divided by registrations in the same cohort.',
    'awaiting_over_7_days','Current awaiting-investment acquisitions older than seven elapsed days.',
    'awaiting_over_14_days','Current awaiting-investment acquisitions older than fourteen elapsed days.',
    'qualifying_due_7_days','Current qualifying acquisitions with a qualification deadline in the next seven days.',
    'qualifying_overdue','Current qualifying acquisitions whose qualification deadline has passed.',
    'qualified_capital','Not included in this report; conversion counts are not commission or capital.'
   ),
   'conversion',(select jsonb_build_object('registered',c.registered,'invested',c.invested,'qualified',c.qualified,
    'registration_to_investment_rate',case when c.registered=0 then 0 else round(c.invested::numeric*100/c.registered,2) end,
    'investment_to_qualification_rate',case when c.invested=0 then 0 else round(c.qualified::numeric*100/c.invested,2) end,
    'team_conversion_rate',case when c.registered=0 then 0 else round(c.qualified::numeric*100/c.registered,2) end) from conversion c),
   'pipeline',(select to_jsonb(p) from pipeline p),
   'attribution_quality',jsonb_build_object('legacy_unverified',(select count(*) from scoped where attribution_quality='legacy_unverified'),
    'unassigned_at_acquisition',(select count(*) from scoped where attribution_quality='unassigned_at_acquisition')),
   'top_zpas',case when v_scope in ('admin','lead_zpa') then
    (select coalesce(jsonb_agg(jsonb_build_object('zpa_id',l.zpa_id,'name',coalesce(l.name,'ZPA'),'registrations',l.registrations,
     'invested',l.invested,'qualified',l.qualified,'conversion_rate',case when l.registrations=0 then 0 else round(l.qualified::numeric*100/l.registrations,2) end,
     'last_acquisition_at',l.last_acquisition_at) order by l.qualified desc,l.registrations desc,l.name),'[]'::jsonb) from leaderboard l)
    else '[]'::jsonb end,
   'inactive_team_members',case when v_scope='lead_zpa' then
    (select coalesce(jsonb_agg(jsonb_build_object('zpa_id',t.zpa_id,'name',coalesce(t.full_name,'ZPA'),
     'last_acquisition_at',(select max(a.attributed_at) from scoped a where a.zpa_id=t.zpa_id),
     'days_since_activity',case when (select max(a.attributed_at) from scoped a where a.zpa_id=t.zpa_id) is null then null
      else floor(extract(epoch from now()-(select max(a.attributed_at) from scoped a where a.zpa_id=t.zpa_id))/86400)::int end)
     order by (select max(a.attributed_at) from scoped a where a.zpa_id=t.zpa_id) nulls first),'[]'::jsonb)
     from active_team t where not exists(select 1 from scoped a where a.zpa_id=t.zpa_id and a.attributed_at>=now()-interval '30 days'))
    else '[]'::jsonb end,
   'lead_teams',case when v_scope='admin' then
    (select coalesce(jsonb_agg(jsonb_build_object('lead_zpa_id',lt.lead_id,'name',lt.name,'team_size',lt.team_size,
     'registrations',lt.registrations,'invested',lt.invested,'qualified',lt.qualified,
     'conversion_rate',case when lt.registrations=0 then 0 else round(lt.qualified::numeric*100/lt.registrations,2) end,
     'awaiting_over_14_days',lt.awaiting_over_14_days,'inactive_members',lt.inactive_members)
     order by lt.awaiting_over_14_days desc,lt.inactive_members desc,lt.qualified desc),'[]'::jsonb) from lead_teams lt)
    else '[]'::jsonb end
  )
 );
end;
$function$;
revoke all on function public.zynth_zpa_reporting_insights(uuid,date,date) from public,anon;
grant execute on function public.zynth_zpa_reporting_insights(uuid,date,date) to authenticated;