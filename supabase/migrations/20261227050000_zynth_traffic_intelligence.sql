create table if not exists public.zynth_traffic_events (
  id bigint generated always as identity primary key,
  visitor_key text not null,
  page_path text not null,
  source text not null default 'direct' check (source in ('google','google_ads','bing','social','referral','direct','other')),
  referrer_host text,
  event_day date not null default (current_date),
  occurred_at timestamptz not null default now(),
  constraint zynth_traffic_events_visitor_page_day_key unique (visitor_key, page_path, event_day)
);
create index if not exists zynth_traffic_events_occurred_at_idx on public.zynth_traffic_events (occurred_at desc);
create index if not exists zynth_traffic_events_source_day_idx on public.zynth_traffic_events (source, event_day desc);
create index if not exists zynth_traffic_events_page_day_idx on public.zynth_traffic_events (page_path, event_day desc);

create table if not exists public.zynth_search_console_daily (
  id bigint generated always as identity primary key,
  property text not null,
  range_start date not null,
  range_end date not null,
  query text not null,
  page text,
  clicks integer not null default 0,
  impressions integer not null default 0,
  ctr numeric(10,6) not null default 0,
  position numeric(10,3) not null default 0,
  synced_at timestamptz not null default now(),
  constraint zynth_search_console_daily_unique unique (property, range_start, range_end, query, page)
);
create index if not exists zynth_search_console_daily_range_idx on public.zynth_search_console_daily (range_end desc, impressions desc);

create table if not exists public.zynth_traffic_settings (
  id boolean primary key default true check (id),
  tracking_enabled boolean not null default true,
  target_keywords text[] not null default '{}',
  monitored_pages text[] not null default '{*}',
  search_console_property text not null default 'sc-domain:zynth.devs.surf',
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.zynth_traffic_settings (id) values (true) on conflict (id) do nothing;

alter table public.zynth_traffic_events enable row level security;
alter table public.zynth_search_console_daily enable row level security;
alter table public.zynth_traffic_settings enable row level security;
revoke all on table public.zynth_traffic_events from anon, authenticated;
revoke all on table public.zynth_search_console_daily from anon, authenticated;
revoke all on table public.zynth_traffic_settings from anon, authenticated;
grant all on table public.zynth_traffic_events to service_role;
grant all on table public.zynth_search_console_daily to service_role;
grant all on table public.zynth_traffic_settings to service_role;
grant usage, select on sequence public.zynth_traffic_events_id_seq to service_role;
grant usage, select on sequence public.zynth_search_console_daily_id_seq to service_role;