-- Make the self-service dashboard's scope definition match historical attribution logic.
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
        'team_scope','Lead ZPA personal referrals plus every acquisition historically attributed to this Lead ZPA at acquisition time; current assignments are displayed separately.'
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
