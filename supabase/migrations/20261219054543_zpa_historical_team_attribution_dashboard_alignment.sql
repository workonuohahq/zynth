-- Align all Lead ZPA team totals with acquisition-time attribution snapshots.
CREATE OR REPLACE FUNCTION public.zynth_lead_zpa_dashboard(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cycle date;
  v_timezone text;
begin
  if auth.uid() is null or auth.uid()<>p_user_id
     or not exists (
       select 1 from public.zynth_user_roles ur
       join public.zynth_roles r on r.id=ur.role_id
       join public.users u on u.id=ur.user_id
       where ur.user_id=p_user_id and r.key='lead_zpa'
         and ur.is_active and r.is_active
         and (ur.expires_at is null or ur.expires_at>now())
         and u.account_status='active'
     )
     or not exists (
       select 1 from public.zynth_user_roles ur
       join public.zynth_roles r on r.id=ur.role_id
       where ur.user_id=p_user_id and r.key='zpa'
         and ur.is_active and r.is_active
         and (ur.expires_at is null or ur.expires_at>now())
     ) then
    raise exception 'LEAD_ZPA_AND_ZPA_ACCESS_REQUIRED';
  end if;

  select coalesce(s.timezone,'Africa/Lagos') into v_timezone
  from public.zynth_zpa_settings s
  where s.id='00000000-0000-0000-0000-000000000001';
  v_timezone:=coalesce(v_timezone,'Africa/Lagos');
  v_cycle:=(date_trunc('month',now() at time zone v_timezone))::date;

  return (
    with active_team_zpas as (
      select distinct la.zpa_id, la.assigned_at
      from public.zynth_zpa_lead_assignments la
      join public.users zu on zu.id=la.zpa_id and zu.account_status='active'
      where la.lead_zpa_id=p_user_id
        and la.status='active'
        and exists (
          select 1 from public.zynth_user_roles ur
          join public.zynth_roles r on r.id=ur.role_id
          where ur.user_id=la.zpa_id and r.key='zpa'
            and ur.is_active and r.is_active
            and (ur.expires_at is null or ur.expires_at>now())
        )
    ),
    tracked_zpas as (
      select p_user_id as zpa_id
      union
      select zpa_id from active_team_zpas
    ),
    personal_metrics as (
      select
        count(*) filter(where a.status='qualified' and a.cycle_month=v_cycle) as qualified_this_month,
        count(*) filter(where a.status='qualified') as all_time_qualified,
        count(*) filter(where a.status='qualifying') as qualifying,
        count(*) filter(where a.status='awaiting_investment') as awaiting_investment,
        coalesce(sum(a.first_investment_amount) filter(where a.status='qualified'),0) as qualified_capital
      from public.zynth_zpa_acquisitions a
      where a.zpa_id=p_user_id
    ),
    team_metrics as (
      select
        count(*) filter(where a.status='qualified' and a.cycle_month=v_cycle) as qualified_this_month,
        count(*) filter(where a.status='qualified') as all_time_qualified,
        count(*) filter(where a.status='qualifying') as qualifying,
        count(*) filter(where a.status='awaiting_investment') as awaiting_investment,
        coalesce(sum(a.first_investment_amount) filter(where a.status='qualified'),0) as qualified_capital
      from public.zynth_zpa_acquisitions a
      where a.attributed_lead_zpa_id=p_user_id
    )
    select jsonb_build_object(
      'profile',(
        select jsonb_build_object(
          'id',u.id,
          'name',coalesce(u.full_name,'Lead ZPA'),
          'code',(select c.code from public.zynth_zpa_codes c where c.zpa_id=u.id and c.active=true order by c.created_at desc limit 1),
          'appointed_at',(select min(ur.assigned_at) from public.zynth_user_roles ur
            join public.zynth_roles r on r.id=ur.role_id
            where ur.user_id=u.id and r.key='lead_zpa' and ur.is_active
              and (ur.expires_at is null or ur.expires_at>now())),
          'personal_zpa_active',true
        ) from public.users u where u.id=p_user_id
      ),
      'cycle_month',v_cycle,
      'timezone',v_timezone,
      'definitions',jsonb_build_object(
        'qualified_this_month','Qualified acquisitions whose qualification cycle begins in the current ZPA reporting month.',
        'all_time_qualified','All acquisitions currently marked qualified, regardless of cycle month.',
        'qualified_capital','Sum of first investment amounts for acquisitions currently marked qualified; all-time.',
        'team_scope','Lead ZPA personal referrals plus currently assigned active ZPAs with active accounts and ZPA roles.'
      ),
      'personal',(
        select jsonb_build_object(
          'qualified_investors',pm.qualified_this_month,
          'all_time_qualified_investors',pm.all_time_qualified,
          'qualifying_investors',pm.qualifying,
          'awaiting_investment',pm.awaiting_investment,
          'qualified_capital',pm.qualified_capital
        ) from personal_metrics pm
      ),
      'overview',(
        select jsonb_build_object(
          'team_size',(select count(*) from active_team_zpas),
          'active_zpas',(select count(*) from active_team_zpas),
          'qualified_investors',tm.qualified_this_month,
          'all_time_qualified_investors',tm.all_time_qualified,
          'qualifying_investors',tm.qualifying,
          'awaiting_investment',tm.awaiting_investment,
          'qualified_capital',tm.qualified_capital,
          'personal_referrals_included',true
        ) from team_metrics tm
      ),
      'team',(
        select coalesce(jsonb_agg(x order by x.qualified_count desc,x.name),'[]'::jsonb)
        from (
          select
            u.id,
            u.full_name as name,
            u.account_status,
            (select c.code from public.zynth_zpa_codes c where c.zpa_id=u.id and c.active=true order by c.created_at desc limit 1) as code,
            atz.assigned_at,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.zpa_id=u.id and a.attributed_lead_zpa_id=p_user_id and a.status='qualified' and a.cycle_month=v_cycle) as qualified_count,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.zpa_id=u.id and a.attributed_lead_zpa_id=p_user_id and a.status='qualified') as all_time_qualified_count,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.zpa_id=u.id and a.attributed_lead_zpa_id=p_user_id and a.status='qualifying') as qualifying_count,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.zpa_id=u.id and a.attributed_lead_zpa_id=p_user_id and a.status='awaiting_investment') as awaiting_investment_count,
            (select coalesce(sum(a.first_investment_amount),0) from public.zynth_zpa_acquisitions a
              where a.zpa_id=u.id and a.attributed_lead_zpa_id=p_user_id and a.status='qualified') as qualified_capital,
            (select max(a.attributed_at) from public.zynth_zpa_acquisitions a where a.zpa_id=u.id and a.attributed_lead_zpa_id=p_user_id) as last_activity
          from active_team_zpas atz
          join public.users u on u.id=atz.zpa_id
        ) x
      )
    )
  );
end;
$function$
;
revoke all on function public.zynth_lead_zpa_dashboard(uuid) from public,anon;
grant execute on function public.zynth_lead_zpa_dashboard(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.zynth_admin_lead_zpa_dashboard(p_admin_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cycle date;
begin
  if auth.uid() is null or auth.uid()<>p_admin_id or not public.zynth_has_role(p_admin_id,'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;

  select (date_trunc('month',now() at time zone coalesce(s.timezone,'Africa/Lagos')))::date
    into v_cycle
  from public.zynth_zpa_settings s
  where s.id='00000000-0000-0000-0000-000000000001';
  v_cycle:=coalesce(v_cycle,(date_trunc('month',now() at time zone 'Africa/Lagos'))::date);

  return (
    with active_leads as (
      select distinct u.id
      from public.users u
      join public.zynth_user_roles ur on ur.user_id=u.id
      join public.zynth_roles r on r.id=ur.role_id
      where r.key='lead_zpa' and ur.is_active and r.is_active
        and (ur.expires_at is null or ur.expires_at>now())
        and u.account_status='active'
    ),
    active_team_zpas as (
      select distinct a.zpa_id
      from public.zynth_zpa_lead_assignments a
      join active_leads l on l.id=a.lead_zpa_id
      join public.users zu on zu.id=a.zpa_id and zu.account_status='active'
      where a.status='active'
        and exists (
          select 1 from public.zynth_user_roles zur
          join public.zynth_roles zr on zr.id=zur.role_id
          where zur.user_id=a.zpa_id and zr.key='zpa'
            and zur.is_active and zr.is_active
            and (zur.expires_at is null or zur.expires_at>now())
        )
    ),
    tracked_zpas as (
      select id as zpa_id from active_leads
      union
      select zpa_id from active_team_zpas
    )
    select jsonb_build_object(
      'cycle_month',v_cycle,
      'overview',jsonb_build_object(
        'lead_count',(select count(*) from active_leads),
        'assigned_zpas',(select count(*) from active_team_zpas),
        'unassigned_zpas',(
          select count(*) from public.zynth_zpa_lead_assignments a
          join public.users zu on zu.id=a.zpa_id and zu.account_status='active'
          where a.status='unassigned'
            and exists (
              select 1 from public.zynth_user_roles ur
              join public.zynth_roles r on r.id=ur.role_id
              where ur.user_id=a.zpa_id and r.key='zpa'
                and ur.is_active and r.is_active
                and (ur.expires_at is null or ur.expires_at>now())
            )
        ),
        'qualified_investors',(
          select count(*) from public.zynth_zpa_acquisitions a
          where a.status='qualified' and a.cycle_month=v_cycle
            and a.attributed_lead_zpa_id in (select id from active_leads)
        ),
        'qualifying_investors',(
          select count(*) from public.zynth_zpa_acquisitions a
          where a.status='qualifying' and a.attributed_lead_zpa_id in (select id from active_leads)
        ),
        'awaiting_investment',(
          select count(*) from public.zynth_zpa_acquisitions a
          where a.status='awaiting_investment' and a.attributed_lead_zpa_id in (select id from active_leads)
        ),
        'all_time_qualified_investors',(
          select count(*) from public.zynth_zpa_acquisitions a
          where a.status='qualified' and a.attributed_lead_zpa_id in (select id from active_leads)
        ),
        'qualified_capital',(
          select coalesce(sum(a.first_investment_amount),0)
          from public.zynth_zpa_acquisitions a
          where a.status='qualified' and a.attributed_lead_zpa_id in (select id from active_leads)
        )
      ),
      'leads',(
        select coalesce(jsonb_agg(x order by x.team_size desc,x.name),'[]'::jsonb)
        from (
          select u.id,u.full_name as name,u.account_status,
            (select c.code from public.zynth_zpa_codes c where c.zpa_id=u.id and c.active=true limit 1) as code,
            (select min(ur.assigned_at) from public.zynth_user_roles ur
              join public.zynth_roles r on r.id=ur.role_id
              where ur.user_id=u.id and r.key='lead_zpa' and ur.is_active
                and (ur.expires_at is null or ur.expires_at>now())) as appointed_at,
            (select count(*) from public.zynth_zpa_lead_assignments a
              join public.users zu on zu.id=a.zpa_id and zu.account_status='active'
              where a.lead_zpa_id=u.id and a.status='active'
                and exists (select 1 from public.zynth_user_roles zur
                  join public.zynth_roles zr on zr.id=zur.role_id
                  where zur.user_id=a.zpa_id and zr.key='zpa'
                    and zur.is_active and zr.is_active
                    and (zur.expires_at is null or zur.expires_at>now()))) as team_size,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.status='qualified' and a.cycle_month=v_cycle
                and a.attributed_lead_zpa_id=u.id) as qualified_count,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.status='qualifying'
                and a.attributed_lead_zpa_id=u.id) as qualifying_count,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.status='awaiting_investment'
                and a.attributed_lead_zpa_id=u.id) as awaiting_investment_count,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.zpa_id=u.id and a.status='qualified') as personal_all_time_qualified_count,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.zpa_id=u.id and a.status='qualified' and a.cycle_month=v_cycle) as personal_qualified_count,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.zpa_id=u.id and a.status='qualifying') as personal_qualifying_count,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.zpa_id=u.id and a.status='awaiting_investment') as personal_awaiting_investment_count,
            (select coalesce(sum(a.first_investment_amount),0) from public.zynth_zpa_acquisitions a
              where a.zpa_id=u.id and a.status='qualified') as personal_qualified_capital,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.status='qualified' and a.attributed_lead_zpa_id=u.id) as all_time_qualified_count,
            (select coalesce(sum(a.first_investment_amount),0) from public.zynth_zpa_acquisitions a
              where a.status='qualified' and a.attributed_lead_zpa_id=u.id) as qualified_capital
          from public.users u
          join active_leads al on al.id=u.id
        ) x
      ),
      'zpas',(
        select coalesce(jsonb_agg(x order by x.name),'[]'::jsonb)
        from (
          select u.id,u.full_name as name,u.account_status,
            (select c.code from public.zynth_zpa_codes c where c.zpa_id=u.id and c.active=true limit 1) as code,
            a.lead_zpa_id,l.full_name as lead_name,a.status as assignment_status,a.assigned_at,
            (select count(*) from public.zynth_zpa_acquisitions ac
              where ac.zpa_id=u.id and ac.attributed_lead_zpa_id=a.lead_zpa_id and ac.status='qualified' and ac.cycle_month=v_cycle) as qualified_count,
            (select count(*) from public.zynth_zpa_acquisitions ac
              where ac.zpa_id=u.id and ac.attributed_lead_zpa_id=a.lead_zpa_id and ac.status='qualifying') as qualifying_count,
            (select coalesce(sum(ac.first_investment_amount),0) from public.zynth_zpa_acquisitions ac
              where ac.zpa_id=u.id and ac.attributed_lead_zpa_id=a.lead_zpa_id and ac.status='qualified') as qualified_capital,
            (select max(ac.attributed_at) from public.zynth_zpa_acquisitions ac where ac.zpa_id=u.id) as last_activity
          from public.users u
          join public.zynth_user_roles ur on ur.user_id=u.id
          join public.zynth_roles r on r.id=ur.role_id
          left join lateral (
            select la.lead_zpa_id,la.status,la.assigned_at
            from public.zynth_zpa_lead_assignments la
            where la.zpa_id=u.id and la.status in ('active','unassigned')
            order by la.assigned_at desc limit 1
          ) a on true
          left join public.users l on l.id=a.lead_zpa_id
          where r.key='zpa' and ur.is_active and r.is_active
            and (ur.expires_at is null or ur.expires_at>now())
          group by u.id,u.full_name,u.account_status,a.lead_zpa_id,l.full_name,a.status,a.assigned_at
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
    )
  );
end;
$function$
;
revoke all on function public.zynth_admin_lead_zpa_dashboard(uuid) from public,anon,authenticated;
grant execute on function public.zynth_admin_lead_zpa_dashboard(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.zynth_zpa_reporting_insights(p_user_id uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_timezone text;
  v_from date;
  v_to date;
  v_from_at timestamptz;
  v_to_exclusive timestamptz;
  v_scope text;
begin
  select coalesce(s.timezone,'Africa/Lagos') into v_timezone
  from public.zynth_zpa_settings s
  where s.id='00000000-0000-0000-0000-000000000001';
  v_timezone:=coalesce(v_timezone,'Africa/Lagos');
  v_from:=coalesce(p_from, (now() at time zone v_timezone)::date - 89);
  v_to:=coalesce(p_to, (now() at time zone v_timezone)::date);
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'AUTHORIZATION_REQUIRED';
  end if;
  if v_from > v_to or v_to - v_from > 365 then
    raise exception 'INVALID_REPORTING_PERIOD';
  end if;
  v_from_at:=v_from::timestamp at time zone v_timezone;
  v_to_exclusive:=(v_to+1)::timestamp at time zone v_timezone;

  if public.zynth_has_role(p_user_id,'admin') then
    v_scope := 'admin';
  elsif public.zynth_has_role(p_user_id,'lead_zpa') then
    v_scope := 'lead_zpa';
  elsif public.zynth_has_role(p_user_id,'zpa') then
    v_scope := 'zpa';
  else
    raise exception 'ZPA_REPORTING_ACCESS_REQUIRED';
  end if;

  return (
    with scoped as (
      select a.* from public.zynth_zpa_acquisitions a
      where (v_scope='admin'
        or (v_scope='lead_zpa' and a.attributed_lead_zpa_id=p_user_id)
        or (v_scope='zpa' and a.zpa_id=p_user_id))
    ),
    cohort as (
      select * from scoped
      where attributed_at >= v_from_at and attributed_at < v_to_exclusive
    ),
    pipeline as (
      select
        count(*) filter(where status='awaiting_investment') as awaiting_total,
        count(*) filter(where status='awaiting_investment' and attributed_at < now()-interval '7 days') as awaiting_over_7_days,
        count(*) filter(where status='awaiting_investment' and attributed_at < now()-interval '14 days') as awaiting_over_14_days,
        count(*) filter(where status='qualifying') as qualifying_total,
        count(*) filter(where status='qualifying' and qualification_due_at > now() and qualification_due_at <= now()+interval '7 days') as qualifying_due_7_days,
        count(*) filter(where status='qualifying' and qualification_due_at < now()) as qualifying_overdue
      from scoped
    ),
    conversion as (
      select count(*) as registered,
        count(*) filter(where first_investment_id is not null and qualifying_started_at < v_to_exclusive) as invested,
        count(*) filter(where status='qualified' and qualified_at is not null and qualified_at < v_to_exclusive) as qualified
      from cohort
    ),
    leaderboard as (
      select a.zpa_id,u.full_name as name,count(*) as registrations,
        count(*) filter(where a.first_investment_id is not null and a.qualifying_started_at < v_to_exclusive) as invested,
        count(*) filter(where a.status='qualified' and a.qualified_at is not null and a.qualified_at < v_to_exclusive) as qualified,
        max(a.attributed_at) as last_acquisition_at
      from cohort a join public.users u on u.id=a.zpa_id
      where v_scope in ('admin','lead_zpa')
      group by a.zpa_id,u.full_name
    ),
    active_team as (
      select distinct la.zpa_id,u.full_name
      from public.zynth_zpa_lead_assignments la
      join public.users u on u.id=la.zpa_id and u.account_status='active'
      where v_scope='lead_zpa' and la.lead_zpa_id=p_user_id and la.status='active'
        and exists(select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
          where ur.user_id=la.zpa_id and r.key='zpa' and ur.is_active and r.is_active
          and (ur.expires_at is null or ur.expires_at>now()))
    ),
    lead_teams as (
      select l.id as lead_id,coalesce(l.full_name,'Lead ZPA') as name,
        (select count(*) from public.zynth_zpa_lead_assignments la
          join public.users zu on zu.id=la.zpa_id and zu.account_status='active'
          where la.lead_zpa_id=l.id and la.status='active'
          and exists(select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
            where ur.user_id=la.zpa_id and r.key='zpa' and ur.is_active and r.is_active
            and (ur.expires_at is null or ur.expires_at>now()))) as team_size,
        (select count(*) from cohort c where c.attributed_lead_zpa_id=l.id) as registrations,
        (select count(*) from cohort c where c.attributed_lead_zpa_id=l.id
          and c.first_investment_id is not null and c.qualifying_started_at < v_to_exclusive) as invested,
        (select count(*) from cohort c where c.attributed_lead_zpa_id=l.id
          and c.status='qualified' and c.qualified_at < v_to_exclusive) as qualified,
        (select count(*) from scoped c where c.attributed_lead_zpa_id=l.id
          and c.status='awaiting_investment' and c.attributed_at < now()-interval '14 days') as awaiting_over_14_days,
        (select count(*) from public.zynth_zpa_lead_assignments la
          join public.users zu on zu.id=la.zpa_id and zu.account_status='active'
          where la.lead_zpa_id=l.id and la.status='active'
          and exists(select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
            where ur.user_id=la.zpa_id and r.key='zpa' and ur.is_active and r.is_active
            and (ur.expires_at is null or ur.expires_at>now()))
          and not exists(select 1 from public.zynth_zpa_acquisitions a
            where a.zpa_id=la.zpa_id and a.attributed_at >= now()-interval '30 days')) as inactive_members
      from public.users l
      where v_scope='admin' and (
        exists(select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
          where ur.user_id=l.id and r.key='lead_zpa' and ur.is_active and r.is_active
          and (ur.expires_at is null or ur.expires_at>now()))
        or exists(select 1 from public.zynth_zpa_acquisitions a where a.attributed_lead_zpa_id=l.id)
      )
    )
    select jsonb_build_object(
      'scope',v_scope,'timezone',v_timezone,
      'period',jsonb_build_object('from',v_from,'to',v_to,'days',(v_to-v_from)+1),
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
      'conversion',(select jsonb_build_object(
        'registered',c.registered,'invested',c.invested,'qualified',c.qualified,
        'registration_to_investment_rate',case when c.registered=0 then 0 else round(c.invested::numeric*100/c.registered,2) end,
        'investment_to_qualification_rate',case when c.invested=0 then 0 else round(c.qualified::numeric*100/c.invested,2) end,
        'team_conversion_rate',case when c.registered=0 then 0 else round(c.qualified::numeric*100/c.registered,2) end
      ) from conversion c),
      'pipeline',(select to_jsonb(p) from pipeline p),
      'attribution_quality',jsonb_build_object(
        'legacy_unverified',(select count(*) from scoped where attribution_quality='legacy_unverified'),
        'unassigned_at_acquisition',(select count(*) from scoped where attribution_quality='unassigned_at_acquisition')
      ),
      'top_zpas',case when v_scope in ('admin','lead_zpa') then
        (select coalesce(jsonb_agg(jsonb_build_object(
          'zpa_id',l.zpa_id,'name',coalesce(l.name,'ZPA'),'registrations',l.registrations,
          'invested',l.invested,'qualified',l.qualified,
          'conversion_rate',case when l.registrations=0 then 0 else round(l.qualified::numeric*100/l.registrations,2) end,
          'last_acquisition_at',l.last_acquisition_at
        ) order by l.qualified desc,l.registrations desc,l.name),'[]'::jsonb) from leaderboard l)
        else '[]'::jsonb end,
      'inactive_team_members',case when v_scope='lead_zpa' then
        (select coalesce(jsonb_agg(jsonb_build_object('zpa_id',t.zpa_id,'name',coalesce(t.full_name,'ZPA'),
          'last_acquisition_at',(select max(a.attributed_at) from scoped a where a.zpa_id=t.zpa_id),
          'days_since_activity',case when (select max(a.attributed_at) from scoped a where a.zpa_id=t.zpa_id) is null then null
            else floor(extract(epoch from now()-(select max(a.attributed_at) from scoped a where a.zpa_id=t.zpa_id))/86400)::int end
        ) order by (select max(a.attributed_at) from scoped a where a.zpa_id=t.zpa_id) nulls first),'[]'::jsonb)
        from active_team t
        where not exists(select 1 from scoped a where a.zpa_id=t.zpa_id and a.attributed_at >= now()-interval '30 days'))
        else '[]'::jsonb end,
      'lead_teams',case when v_scope='admin' then
        (select coalesce(jsonb_agg(jsonb_build_object(
          'lead_zpa_id',lt.lead_id,'name',lt.name,'is_active',exists(select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id where ur.user_id=lt.lead_id and r.key='lead_zpa' and ur.is_active and r.is_active and (ur.expires_at is null or ur.expires_at>now())),'team_size',lt.team_size,
          'registrations',lt.registrations,'invested',lt.invested,'qualified',lt.qualified,
          'conversion_rate',case when lt.registrations=0 then 0 else round(lt.qualified::numeric*100/lt.registrations,2) end,
          'awaiting_over_14_days',lt.awaiting_over_14_days,'inactive_members',lt.inactive_members
        ) order by lt.awaiting_over_14_days desc,lt.inactive_members desc,lt.qualified desc),'[]'::jsonb)
        from lead_teams lt)
        else '[]'::jsonb end
    )
  );
end;
$function$
;
revoke all on function public.zynth_zpa_reporting_insights(uuid,date,date) from public,anon;
grant execute on function public.zynth_zpa_reporting_insights(uuid,date,date) to authenticated;
