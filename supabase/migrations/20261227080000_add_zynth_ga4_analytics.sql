create table if not exists public.zynth_analytics_config (
  id boolean primary key default true check (id is true),
  measurement_id text null,
  updated_at timestamptz not null default now(),
  updated_by uuid null references auth.users(id) on delete set null,
  constraint zynth_analytics_measurement_id_format
    check (measurement_id is null or measurement_id ~ '^G-[A-Z0-9]{10}$')
);

insert into public.zynth_analytics_config (id, measurement_id)
values (true, null)
on conflict (id) do nothing;

alter table public.zynth_analytics_config enable row level security;
revoke all on table public.zynth_analytics_config from anon, authenticated;
grant all on table public.zynth_analytics_config to service_role;
