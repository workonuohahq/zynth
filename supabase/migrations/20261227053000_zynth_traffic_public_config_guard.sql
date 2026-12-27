create or replace function public.zynth_traffic_is_enabled(p_page_path text)
returns boolean language sql stable security definer set search_path = public
as $$
  select coalesce((select tracking_enabled and (monitored_pages @> array['*']::text[] or monitored_pages @> array[p_page_path]::text[]) from public.zynth_traffic_settings where id = true), false);
$$;
revoke all on function public.zynth_traffic_is_enabled(text) from public;
grant execute on function public.zynth_traffic_is_enabled(text) to anon, authenticated;
drop policy if exists zynth_traffic_settings_public_read on public.zynth_traffic_settings;
revoke select on public.zynth_traffic_settings from anon;
drop policy if exists zynth_traffic_events_public_insert on public.zynth_traffic_events;
create policy zynth_traffic_events_public_insert on public.zynth_traffic_events for insert to anon, authenticated with check (
  visitor_key ~ '^[0-9a-f]{64}$' and page_path like '/%' and page_path not like '//%'
  and page_path not like '/admin%' and page_path not like '/dashboard%' and page_path not like '/trader%'
  and page_path not like '/api%' and page_path not like '/auth%' and page_path not like '/login%'
  and page_path not like '/register%' and page_path not like '/install%'
  and source in ('google','google_ads','bing','social','referral','direct','other')
  and event_day = current_date and public.zynth_traffic_is_enabled(page_path)
);