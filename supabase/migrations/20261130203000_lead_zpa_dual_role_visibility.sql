-- Clarify and expose the two independent capabilities of a dual-role Lead ZPA.
-- A Lead ZPA remains a ZPA for personal referrals and earnings; personal activity is never mixed into team totals.

create or replace function public.zynth_lead_zpa_dashboard(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_cycle date;
  v_timezone text;
begin
  if auth.uid() is null or auth.uid()<>p_user_id or
     not exists (
       select 1 from public.zynth_user_roles ur
       join public.zynth_roles r on r.id=ur.role_id
       where ur.user_id=p_user_id and r.key='lead_zpa'
         and ur.is_active and r.is_active
         and (ur.expires_at is null or ur.expires_at>now())
     ) or
     not exists (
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

  return jsonb_build_object(
    'profile',(
      select jsonb_build_object(
        'id',u.id,
        'name',coalesce(u.full_name,'Lead ZPA'),
        'code',(select c.code from public.zynth_zpa_codes c where c.zpa_id=u.id and c.active=true limit 1),
        'appointed_at',(select min(ur.assigned_at) from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id where ur.user_id=u.id and r.key='lead_zpa' and ur.is_active),
        'personal_zpa_active',true
      )
      from public.users u where u.id=p_user_id
    ),
    'personal',jsonb_build_object(
      'qualified_investors',(select count(*) from public.zynth_zpa_acquisitions a where a.zpa_id=p_user_id and a.status='qualified' and a.cycle_month=v_cycle),
      'qualifying_investors',(select count(*) from public.zynth_zpa_acquisitions a where a.zpa_id=p_user_id and a.status='qualifying'),
      'awaiting_investment',(select count(*) from public.zynth_zpa_acquisitions a where a.zpa_id=p_user_id and a.status='awaiting_investment'),
      'qualified_capital',(select coalesce(sum(a.first_investment_amount),0) from public.zynth_zpa_acquisitions a where a.zpa_id=p_user_id and a.status='qualified'),
      'all_time_qualified_investors',(select count(*) from public.zynth_zpa_acquisitions a where a.zpa_id=p_user_id and a.status='qualified')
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

revoke all on function public.zynth_lead_zpa_dashboard(uuid) from public,anon,authenticated;
grant execute on function public.zynth_lead_zpa_dashboard(uuid) to authenticated;
