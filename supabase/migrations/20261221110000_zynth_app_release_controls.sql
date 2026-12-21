create table if not exists public.zynth_app_release_controls (
  platform text primary key check (platform = 'android'),
  installation_paused boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.zynth_app_release_controls (platform)
values ('android')
on conflict (platform) do nothing;

alter table public.zynth_app_release_controls enable row level security;

revoke all on table public.zynth_app_release_controls from public;
grant select on table public.zynth_app_release_controls to anon, authenticated;
grant insert, update on table public.zynth_app_release_controls to authenticated;

drop policy if exists zynth_app_release_controls_public_read on public.zynth_app_release_controls;
create policy zynth_app_release_controls_public_read
  on public.zynth_app_release_controls
  for select to anon, authenticated
  using (true);

drop policy if exists zynth_app_release_controls_admin_insert on public.zynth_app_release_controls;
create policy zynth_app_release_controls_admin_insert
  on public.zynth_app_release_controls
  for insert to authenticated
  with check (public.zynth_has_role(auth.uid(), 'admin') and exists (select 1 from public.users u where u.id = auth.uid() and u.account_status = 'active'));

drop policy if exists zynth_app_release_controls_admin_update on public.zynth_app_release_controls;
create policy zynth_app_release_controls_admin_update
  on public.zynth_app_release_controls
  for update to authenticated
  using (public.zynth_has_role(auth.uid(), 'admin') and exists (select 1 from public.users u where u.id = auth.uid() and u.account_status = 'active'))
  with check (public.zynth_has_role(auth.uid(), 'admin') and exists (select 1 from public.users u where u.id = auth.uid() and u.account_status = 'active'));
