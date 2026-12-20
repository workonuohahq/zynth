insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'zynth-app-releases',
  'zynth-app-releases',
  true,
  209715200,
  array['application/vnd.android.package-archive']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.zynth_pwa_releases (
  platform text primary key check (platform in ('android')),
  version text not null check (version ~ '^[0-9A-Za-z][0-9A-Za-z.+_-]{0,39}$'),
  file_name text not null check (right(lower(file_name), 4) = '.apk'),
  file_path text not null unique,
  file_size bigint not null check (file_size > 0 and file_size <= 209715200),
  mime_type text not null check (mime_type = 'application/vnd.android.package-archive'),
  published_by uuid not null references public.users(id) on delete restrict,
  updated_at timestamptz not null default now()
);

alter table public.zynth_pwa_releases enable row level security;
revoke all on table public.zynth_pwa_releases from anon, authenticated;
grant all on table public.zynth_pwa_releases to service_role;
