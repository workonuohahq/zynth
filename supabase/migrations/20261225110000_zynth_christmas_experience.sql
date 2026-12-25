create table if not exists public.zynth_christmas_experience (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  snow_enabled boolean not null default true,
  sleigh_enabled boolean not null default true,
  walkby_enabled boolean not null default true,
  sparkles_enabled boolean not null default true,
  greeting_enabled boolean not null default true,
  intensity text not null default 'balanced' check (intensity in ('subtle','balanced','festive')),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
insert into public.zynth_christmas_experience(singleton) values(true) on conflict(singleton) do nothing;
alter table public.zynth_christmas_experience enable row level security;
revoke all on table public.zynth_christmas_experience from public, anon, authenticated, service_role;
grant select on table public.zynth_christmas_experience to anon, authenticated;
grant update on table public.zynth_christmas_experience to authenticated;
grant all on table public.zynth_christmas_experience to service_role;
drop policy if exists "Authenticated users can read Christmas experience" on public.zynth_christmas_experience;
create policy "Authenticated users can read Christmas experience" on public.zynth_christmas_experience for select to anon, authenticated using(true);
drop policy if exists "Active administrators can update Christmas experience" on public.zynth_christmas_experience;
create policy "Active administrators can update Christmas experience" on public.zynth_christmas_experience for update to authenticated
using(public.zynth_has_role(auth.uid(),'admin') and exists(select 1 from public.users u where u.id=auth.uid() and u.account_status='active'))
with check(public.zynth_has_role(auth.uid(),'admin') and exists(select 1 from public.users u where u.id=auth.uid() and u.account_status='active'));
comment on table public.zynth_christmas_experience is 'Single-row, administrator-controlled seasonal presentation settings for the global ZYNTH interface.';
