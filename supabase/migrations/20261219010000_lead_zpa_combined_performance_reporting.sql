-- Lead ZPA personal referrals are included in combined team performance.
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
            and a.zpa_id in (select zpa_id from tracked_zpas)
        ),
        'qualifying_investors',(
          select count(*) from public.zynth_zpa_acquisitions a
          where a.status='qualifying' and a.zpa_id in (select zpa_id from tracked_zpas)
        ),
        'awaiting_investment',(
          select count(*) from public.zynth_zpa_acquisitions a
          where a.status='awaiting_investment' and a.zpa_id in (select zpa_id from tracked_zpas)
        ),
        'all_time_qualified_investors',(
          select count(*) from public.zynth_zpa_acquisitions a
          where a.status='qualified' and a.zpa_id in (select zpa_id from tracked_zpas)
        ),
        'qualified_capital',(
          select coalesce(sum(a.first_investment_amount),0)
          from public.zynth_zpa_acquisitions a
          where a.status='qualified' and a.zpa_id in (select zpa_id from tracked_zpas)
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
                and (a.zpa_id=u.id or exists (
                  select 1 from public.zynth_zpa_lead_assignments la
                  join public.users zu on zu.id=la.zpa_id and zu.account_status='active'
                  where la.zpa_id=a.zpa_id and la.lead_zpa_id=u.id and la.status='active'
                    and exists (select 1 from public.zynth_user_roles zur
                      join public.zynth_roles zr on zr.id=zur.role_id
                      where zur.user_id=la.zpa_id and zr.key='zpa'
                        and zur.is_active and zr.is_active
                        and (zur.expires_at is null or zur.expires_at>now()))
                ))) as qualified_count,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.status='qualifying'
                and (a.zpa_id=u.id or exists (
                  select 1 from public.zynth_zpa_lead_assignments la
                  join public.users zu on zu.id=la.zpa_id and zu.account_status='active'
                  where la.zpa_id=a.zpa_id and la.lead_zpa_id=u.id and la.status='active'
                    and exists (select 1 from public.zynth_user_roles zur
                      join public.zynth_roles zr on zr.id=zur.role_id
                      where zur.user_id=la.zpa_id and zr.key='zpa'
                        and zur.is_active and zr.is_active
                        and (zur.expires_at is null or zur.expires_at>now()))
                ))) as qualifying_count,
            (select count(*) from public.zynth_zpa_acquisitions a
              where a.status='awaiting_investment'
                and (a.zpa_id=u.id or exists (
                  select 1 from public.zynth_zpa_lead_assignments la
                  join public.users zu on zu.id=la.zpa_id and zu.account_status='active'
                  where la.zpa_id=a.zpa_id and la.lead_zpa_id=u.id and la.status='active'
                    and exists (select 1 from public.zynth_user_roles zur
                      join public.zynth_roles zr on zr.id=zur.role_id
                      where zur.user_id=la.zpa_id and zr.key='zpa'
                        and zur.is_active and zr.is_active
                        and (zur.expires_at is null or zur.expires_at>now()))
                ))) as awaiting_investment_count,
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
              where a.status='qualified' and (a.zpa_id=u.id or exists (
                select 1 from public.zynth_zpa_lead_assignments la
                join public.users zu on zu.id=la.zpa_id and zu.account_status='active'
                where la.zpa_id=a.zpa_id and la.lead_zpa_id=u.id and la.status='active'
                  and exists (select 1 from public.zynth_user_roles zur
                    join public.zynth_roles zr on zr.id=zur.role_id
                    where zur.user_id=la.zpa_id and zr.key='zpa'
                      and zur.is_active and zr.is_active
                      and (zur.expires_at is null or zur.expires_at>now()))
              ))) as all_time_qualified_count,
            (select coalesce(sum(a.first_investment_amount),0) from public.zynth_zpa_acquisitions a
              where a.status='qualified' and (a.zpa_id=u.id or exists (
                select 1 from public.zynth_zpa_lead_assignments la
                join public.users zu on zu.id=la.zpa_id and zu.account_status='active'
                where la.zpa_id=a.zpa_id and la.lead_zpa_id=u.id and la.status='active'
                  and exists (select 1 from public.zynth_user_roles zur
                    join public.zynth_roles zr on zr.id=zur.role_id
                    where zur.user_id=la.zpa_id and zr.key='zpa'
                      and zur.is_active and zr.is_active
                      and (zur.expires_at is null or zur.expires_at>now()))
              ))) as qualified_capital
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
              where ac.zpa_id=u.id and ac.status='qualified' and ac.cycle_month=v_cycle) as qualified_count,
            (select count(*) from public.zynth_zpa_acquisitions ac
              where ac.zpa_id=u.id and ac.status='qualifying') as qualifying_count,
            (select coalesce(sum(ac.first_investment_amount),0) from public.zynth_zpa_acquisitions ac
              where ac.zpa_id=u.id and ac.status='qualified') as qualified_capital,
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


revoke all on function public.zynth_admin_lead_zpa_dashboard(uuid) from public,anon,authenticated;
grant execute on function public.zynth_admin_lead_zpa_dashboard(uuid) to authenticated;
