-- The existing sign-out RPC emits session_signed_out; retain that valid legacy
-- event while also supporting the canonical logout event used by the new route.
alter table public.zynth_security_login_events
  drop constraint if exists zynth_security_login_events_event_type_check;
alter table public.zynth_security_login_events
  add constraint zynth_security_login_events_event_type_check
  check (event_type = any (array[
    'login_success','login_failure','logout','session_signed_out',
    'session_revoked','all_sessions_revoked','new_device','password_change',
    'email_change','reauth_required','suspicious_login',
    'single_device_session_started'
  ]::text[]));

-- Bind push subscriptions to the exact active ZYNTH security session.
alter table public.zynth_push_subscriptions
  add column if not exists security_session_id uuid,
  add column if not exists device_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'zynth_push_subscriptions_security_session_fk') then
    alter table public.zynth_push_subscriptions
      add constraint zynth_push_subscriptions_security_session_fk
      foreign key (security_session_id) references public.zynth_security_sessions(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'zynth_push_subscriptions_device_fk') then
    alter table public.zynth_push_subscriptions
      add constraint zynth_push_subscriptions_device_fk
      foreign key (device_id) references public.zynth_security_devices(id) on delete set null;
  end if;
end $$;

create index if not exists idx_zynth_push_subscriptions_active_session
  on public.zynth_push_subscriptions(security_session_id)
  where revoked_at is null;

-- Legacy subscriptions have no trustworthy session owner. Retire them so they
-- cannot continue receiving account-wide pushes; users explicitly re-enable.
update public.zynth_push_subscriptions
set revoked_at = coalesce(revoked_at, now())
where revoked_at is null;

create or replace function public.zynth_revoke_push_for_security_session()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if (old.revoked_at is null and new.revoked_at is not null)
     or (old.current is true and new.current is false)
     or (new.expires_at is not null and new.expires_at <= now()
         and (old.expires_at is null or old.expires_at > now())) then
    update public.zynth_push_subscriptions
    set revoked_at = coalesce(revoked_at, now())
    where security_session_id = new.id
      and revoked_at is null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_zynth_revoke_push_for_security_session on public.zynth_security_sessions;
create trigger trg_zynth_revoke_push_for_security_session
after update of revoked_at, current, expires_at on public.zynth_security_sessions
for each row execute function public.zynth_revoke_push_for_security_session();

create or replace function public.zynth_revoke_sessions_for_security_device()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.revoked_at is null and new.revoked_at is not null then
    update public.zynth_security_sessions
    set revoked_at = coalesce(revoked_at, now()),
        current = false,
        revoke_reason = coalesce(revoke_reason, 'device_revoked')
    where device_id = new.id
      and user_id = new.user_id
      and revoked_at is null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_zynth_revoke_sessions_for_security_device on public.zynth_security_devices;
create trigger trg_zynth_revoke_sessions_for_security_device
after update of revoked_at on public.zynth_security_devices
for each row execute function public.zynth_revoke_sessions_for_security_device();

create or replace function public.zynth_current_security_session_id()
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_auth_session_id uuid := nullif(auth.jwt()->>'session_id', '')::uuid;
  v_id uuid;
begin
  if v_user_id is null or v_auth_session_id is null then
    return null;
  end if;

  select s.id into v_id
  from public.zynth_security_sessions s
  join public.zynth_security_devices d
    on d.id = s.device_id and d.user_id = s.user_id and d.revoked_at is null
  join public.zynth_pwa_devices p
    on p.user_id = s.user_id and p.token_hash = s.session_key_hash and p.revoked_at is null
  where s.user_id = v_user_id
    and s.auth_session_id = v_auth_session_id
    and s.current = true
    and s.revoked_at is null
    and (s.expires_at is null or s.expires_at > now())
  order by s.created_at desc
  limit 1;

  return v_id;
end;
$$;

create or replace function public.zynth_register_push_subscription_v2(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_auth_session_id uuid := nullif(auth.jwt()->>'session_id', '')::uuid;
  v_session_id uuid;
  v_device_id uuid;
begin
  if v_user_id is null or v_auth_session_id is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '42501';
  end if;

  if p_endpoint is null or length(p_endpoint) < 16 or length(p_endpoint) > 2048
     or p_p256dh is null or length(p_p256dh) < 16 or length(p_p256dh) > 512
     or p_auth is null or length(p_auth) < 8 or length(p_auth) > 512 then
    raise exception 'INVALID_PUSH_SUBSCRIPTION' using errcode = '22023';
  end if;

  select s.id, s.device_id
    into v_session_id, v_device_id
  from public.zynth_security_sessions s
  join public.zynth_security_devices d
    on d.id = s.device_id and d.user_id = s.user_id and d.revoked_at is null
  join public.zynth_pwa_devices p
    on p.user_id = s.user_id and p.token_hash = s.session_key_hash and p.revoked_at is null
  where s.user_id = v_user_id
    and s.auth_session_id = v_auth_session_id
    and s.current = true
    and s.revoked_at is null
    and (s.expires_at is null or s.expires_at > now())
  order by s.created_at desc
  limit 1
  for update of s;

  if v_session_id is null or v_device_id is null then
    raise exception 'ACTIVE_DEVICE_SESSION_REQUIRED' using errcode = '42501';
  end if;

  -- Never leave another session's endpoint active for this account.
  update public.zynth_push_subscriptions
  set revoked_at = coalesce(revoked_at, now())
  where user_id = v_user_id
    and security_session_id is distinct from v_session_id
    and revoked_at is null;

  insert into public.zynth_push_subscriptions (
    user_id, endpoint, p256dh, auth, user_agent,
    last_seen_at, revoked_at, security_session_id, device_id
  )
  values (
    v_user_id, p_endpoint, p_p256dh, p_auth,
    left(coalesce(p_user_agent, ''), 500), now(), null, v_session_id, v_device_id
  )
  on conflict (user_id, endpoint) do update
    set p256dh = excluded.p256dh,
        auth = excluded.auth,
        user_agent = excluded.user_agent,
        last_seen_at = now(),
        revoked_at = null,
        security_session_id = excluded.security_session_id,
        device_id = excluded.device_id;

  insert into public.zynth_notification_preferences (user_id, push_enabled, updated_at)
  values (v_user_id, true, now())
  on conflict (user_id) do update
    set push_enabled = true, updated_at = now();
end;
$$;

-- Keep the legacy RPC name safe for any older deployed client still calling it.
create or replace function public.zynth_register_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.zynth_register_push_subscription_v2(p_endpoint, p_p256dh, p_auth, p_user_agent);
$$;

create or replace function public.zynth_get_push_delivery_context(
  p_notification_id uuid,
  p_secret text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_notice jsonb;
  v_preferences jsonb;
  v_subscriptions jsonb;
begin
  if not exists (
    select 1 from vault.decrypted_secrets
    where name = 'zynth_push_worker_secret'
      and decrypted_secret = p_secret
  ) then
    raise exception 'Unauthorized';
  end if;

  select to_jsonb(n) into v_notice
  from public.notifications n
  where n.id = p_notification_id;

  if v_notice is null then
    return jsonb_build_object('notification', null);
  end if;

  select coalesce(to_jsonb(p), '{}'::jsonb) into v_preferences
  from public.zynth_notification_preferences p
  where p.user_id = (v_notice->>'user_id')::uuid;

  -- Expiry is time-based, so materialize it at delivery time. The session
  -- trigger revokes its subscriptions in this same transaction.
  update public.zynth_security_sessions
  set revoked_at = now(), current = false, revoke_reason = coalesce(revoke_reason, 'session_expired')
  where user_id = (v_notice->>'user_id')::uuid
    and revoked_at is null
    and current = true
    and expires_at is not null
    and expires_at <= now();

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ps.id, 'endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth
  )), '[]'::jsonb)
  into v_subscriptions
  from public.zynth_push_subscriptions ps
  join public.zynth_security_sessions ss
    on ss.id = ps.security_session_id
   and ss.user_id = ps.user_id
   and ss.device_id = ps.device_id
   and ss.current = true
   and ss.revoked_at is null
   and (ss.expires_at is null or ss.expires_at > now())
  join public.zynth_security_devices sd
    on sd.id = ss.device_id
   and sd.user_id = ss.user_id
   and sd.revoked_at is null
  join public.zynth_pwa_devices pd
    on pd.user_id = ss.user_id
   and pd.token_hash = ss.session_key_hash
   and pd.revoked_at is null
  where ps.user_id = (v_notice->>'user_id')::uuid
    and ps.revoked_at is null
    and ps.security_session_id is not null;

  return jsonb_build_object(
    'notification', v_notice,
    'preferences', coalesce(v_preferences, '{}'::jsonb),
    'subscriptions', v_subscriptions
  );
end;
$$;

revoke all on function public.zynth_current_security_session_id() from public;
grant execute on function public.zynth_current_security_session_id() to authenticated;
revoke all on function public.zynth_register_push_subscription_v2(text,text,text,text) from public;
grant execute on function public.zynth_register_push_subscription_v2(text,text,text,text) to authenticated;
revoke all on function public.zynth_register_push_subscription(text,text,text,text) from public;
grant execute on function public.zynth_register_push_subscription(text,text,text,text) to authenticated;

-- Logout by the authenticated Supabase Auth session, including browser sessions
-- where a PWA install credential is not present.
create or replace function public.zynth_security_end_current_session_v2(
  p_auth_session_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_session_id uuid;
begin
  if v_user_id is null or p_auth_session_id is null then
    return false;
  end if;

  update public.zynth_security_sessions
  set revoked_at = now(), current = false, revoke_reason = 'user_signed_out'
  where user_id = v_user_id
    and auth_session_id = p_auth_session_id
    and revoked_at is null
    and current = true
  returning id into v_session_id;

  if v_session_id is null then
    return false;
  end if;

  insert into public.zynth_security_login_events(user_id, session_id, event_type, success, metadata)
  values(v_user_id, v_session_id, 'logout', true,
    jsonb_build_object('reason', 'user_signed_out'));

  return true;
end;
$$;

revoke all on function public.zynth_security_end_current_session_v2(uuid) from public;
grant execute on function public.zynth_security_end_current_session_v2(uuid) to authenticated;

notify pgrst, 'reload schema';
