-- Register a browser push subscription and enable the user's push preference atomically.
-- This function runs with the caller's authenticated role so RLS remains in force.
create or replace function public.zynth_register_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '42501';
  end if;

  if p_endpoint is null or length(p_endpoint) < 16 or length(p_endpoint) > 2048
     or p_p256dh is null or length(p_p256dh) < 16 or length(p_p256dh) > 512
     or p_auth is null or length(p_auth) < 8 or length(p_auth) > 512 then
    raise exception 'INVALID_PUSH_SUBSCRIPTION' using errcode = '22023';
  end if;

  insert into public.zynth_push_subscriptions (
    user_id, endpoint, p256dh, auth, user_agent, last_seen_at, revoked_at
  )
  values (
    v_user_id, p_endpoint, p_p256dh, p_auth, left(coalesce(p_user_agent, ''), 500), now(), null
  )
  on conflict (user_id, endpoint) do update
    set p256dh = excluded.p256dh,
        auth = excluded.auth,
        user_agent = excluded.user_agent,
        last_seen_at = now(),
        revoked_at = null;

  insert into public.zynth_notification_preferences (user_id, push_enabled, updated_at)
  values (v_user_id, true, now())
  on conflict (user_id) do update
    set push_enabled = true,
        updated_at = now();
end;
$$;

revoke all on function public.zynth_register_push_subscription(text,text,text,text) from public, anon;
grant execute on function public.zynth_register_push_subscription(text,text,text,text) to authenticated;

comment on function public.zynth_register_push_subscription(text,text,text,text)
  is 'Atomically upserts the authenticated user device subscription and enables push preference.';
