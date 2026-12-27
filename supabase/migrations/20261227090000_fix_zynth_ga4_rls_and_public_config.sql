grant select, insert, update on table public.zynth_analytics_config to authenticated;

drop policy if exists "zynth_admin_manage_analytics_config" on public.zynth_analytics_config;
create policy "zynth_admin_manage_analytics_config"
on public.zynth_analytics_config
for all
to authenticated
using (
  auth.uid() is not null
  and 'admin' = any(public.zynth_get_my_roles(auth.uid()))
  and exists (
    select 1 from public.users u
    where u.id = auth.uid() and u.account_status = 'active'
  )
)
with check (
  auth.uid() is not null
  and 'admin' = any(public.zynth_get_my_roles(auth.uid()))
  and exists (
    select 1 from public.users u
    where u.id = auth.uid() and u.account_status = 'active'
  )
);

create or replace function public.zynth_get_public_ga4_measurement_id()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select measurement_id
  from public.zynth_analytics_config
  where id is true
  limit 1;
$$;

revoke all on function public.zynth_get_public_ga4_measurement_id() from public;
grant execute on function public.zynth_get_public_ga4_measurement_id() to anon, authenticated;
