grant insert on public.zynth_traffic_events to anon, authenticated;
grant select on public.zynth_traffic_events to authenticated;
grant usage, select on sequence public.zynth_traffic_events_id_seq to anon, authenticated;
grant select, insert, update on public.zynth_search_console_daily to authenticated;
grant usage, select on sequence public.zynth_search_console_daily_id_seq to authenticated;
grant select on public.zynth_traffic_settings to anon, authenticated;
grant insert, update on public.zynth_traffic_settings to authenticated;

create policy zynth_traffic_events_public_insert on public.zynth_traffic_events for insert to anon, authenticated with check (
  visitor_key ~ '^[0-9a-f]{64}$' and page_path like '/%' and page_path not like '//%'
  and page_path not like '/admin%' and page_path not like '/dashboard%' and page_path not like '/trader%'
  and page_path not like '/api%' and page_path not like '/auth%' and page_path not like '/login%'
  and page_path not like '/register%' and page_path not like '/install%'
  and source in ('google','google_ads','bing','social','referral','direct','other') and event_day = current_date
);
create policy zynth_traffic_events_admin_read on public.zynth_traffic_events for select to authenticated using (coalesce(public.zynth_get_my_roles(auth.uid()), '{}'::text[]) @> array['admin']::text[]);

create policy zynth_search_console_admin_read on public.zynth_search_console_daily for select to authenticated using (coalesce(public.zynth_get_my_roles(auth.uid()), '{}'::text[]) @> array['admin']::text[]);
create policy zynth_search_console_admin_insert on public.zynth_search_console_daily for insert to authenticated with check (coalesce(public.zynth_get_my_roles(auth.uid()), '{}'::text[]) @> array['admin']::text[]);
create policy zynth_search_console_admin_update on public.zynth_search_console_daily for update to authenticated using (coalesce(public.zynth_get_my_roles(auth.uid()), '{}'::text[]) @> array['admin']::text[]) with check (coalesce(public.zynth_get_my_roles(auth.uid()), '{}'::text[]) @> array['admin']::text[]);

create policy zynth_traffic_settings_public_read on public.zynth_traffic_settings for select to anon using (true);
create policy zynth_traffic_settings_admin_read on public.zynth_traffic_settings for select to authenticated using (coalesce(public.zynth_get_my_roles(auth.uid()), '{}'::text[]) @> array['admin']::text[]);
create policy zynth_traffic_settings_admin_insert on public.zynth_traffic_settings for insert to authenticated with check (coalesce(public.zynth_get_my_roles(auth.uid()), '{}'::text[]) @> array['admin']::text[]);
create policy zynth_traffic_settings_admin_update on public.zynth_traffic_settings for update to authenticated using (coalesce(public.zynth_get_my_roles(auth.uid()), '{}'::text[]) @> array['admin']::text[]) with check (coalesce(public.zynth_get_my_roles(auth.uid()), '{}'::text[]) @> array['admin']::text[]);