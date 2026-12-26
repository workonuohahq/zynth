-- Enforce one active ZYNTH device session per account and retain only concise device/session history.
alter table public.zynth_security_sessions
  add column if not exists auth_session_id uuid;

create unique index if not exists zynth_security_sessions_auth_session_uidx
  on public.zynth_security_sessions(auth_session_id)
  where auth_session_id is not null;

-- Expire stale rows, then keep only the most recently active session per account.
update public.zynth_security_sessions
set revoked_at = coalesce(revoked_at, now()),
    current = false,
    revoke_reason = coalesce(revoke_reason, 'expired_session_cleanup')
where revoked_at is null
  and expires_at is not null
  and expires_at <= now();

-- A signed-out/revoked PWA credential cannot keep an otherwise stale session alive.
update public.zynth_security_sessions s
set revoked_at = now(), current = false, revoke_reason = 'pwa_credential_revoked'
where s.revoked_at is null
  and not exists (
    select 1 from public.zynth_pwa_devices p
    where p.user_id = s.user_id and p.token_hash = s.session_key_hash and p.revoked_at is null
  );

with ranked as (
  select id, row_number() over (
    partition by user_id order by last_seen_at desc nulls last, created_at desc
  ) as rn
  from public.zynth_security_sessions
  where revoked_at is null
)
update public.zynth_security_sessions s
set revoked_at = now(), current = false, revoke_reason = 'single_device_policy_migration'
from ranked r
where r.id = s.id and r.rn > 1;

update public.zynth_security_sessions
set current = true
where revoked_at is null;

create unique index if not exists zynth_security_sessions_one_active_user_uidx
  on public.zynth_security_sessions(user_id)
  where revoked_at is null;

-- Keep the three most recent session records and three most recently seen devices per user.
with ranked as (
  select id, row_number() over (
    partition by user_id
    order by (revoked_at is null) desc, last_seen_at desc nulls last, created_at desc
  ) as rn
  from public.zynth_security_sessions
)
delete from public.zynth_security_sessions s
using ranked r
where s.id = r.id and r.rn > 3;

with ranked as (
  select id, row_number() over (
    partition by d.user_id order by exists (
      select 1 from public.zynth_security_sessions s
      where s.user_id = d.user_id and s.device_id = d.id
        and s.revoked_at is null and s.current = true
    ) desc, (d.revoked_at is null) desc, d.last_seen_at desc nulls last, d.first_seen_at desc
  ) as rn
  from public.zynth_security_devices d
)
delete from public.zynth_security_devices d
using ranked r
where d.id = r.id and r.rn > 3;

-- PWA credentials are device identities too. Preserve the active session credential first.
with ranked as (
  select p.id, row_number() over (
    partition by p.user_id
    order by (p.revoked_at is null) desc, exists (
      select 1 from public.zynth_security_sessions s
      where s.user_id = p.user_id
        and s.session_key_hash = p.token_hash
        and s.revoked_at is null
        and s.current = true
    ) desc, p.last_seen_at desc nulls last, p.created_at desc
  ) as rn
  from public.zynth_pwa_devices p
)
delete from public.zynth_pwa_devices p
using ranked r
where p.id = r.id and r.rn > 3;

create or replace function public.zynth_security_register_session_v2(
  p_session_key text,
  p_device_id uuid,
  p_auth_session_id uuid,
  p_user_agent text default null,
  p_expires_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_user uuid := auth.uid();
  v_hash text;
  v_auth_created_at timestamptz;
  v_latest_created_at timestamptz;
  v_existing_id uuid;
  v_existing_revoked_at timestamptz;
  v_existing_auth_session_id uuid;
  v_id uuid;
  v_replaced integer := 0;
begin
  if v_user is null then raise exception 'AUTHENTICATION_REQUIRED'; end if;
  if length(coalesce(p_session_key,'')) < 20 then raise exception 'INVALID_SESSION_KEY'; end if;
  if p_auth_session_id is null then raise exception 'AUTH_SESSION_REQUIRED'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));

  select s.created_at into v_auth_created_at
  from auth.sessions s
  where s.id = p_auth_session_id and s.user_id = v_user;
  if v_auth_created_at is null then raise exception 'AUTH_SESSION_NOT_FOUND'; end if;

  if p_device_id is not null and not exists (
    select 1 from public.zynth_security_devices d
    where d.id = p_device_id and d.user_id = v_user
  ) then raise exception 'INVALID_DEVICE'; end if;

  v_hash := encode(digest(p_session_key, 'sha256'), 'hex');

  -- Prefer the exact Auth session, then the persistent install credential.
  select s.id, s.revoked_at, s.auth_session_id
    into v_existing_id, v_existing_revoked_at, v_existing_auth_session_id
  from public.zynth_security_sessions s
  where s.user_id = v_user
    and (s.auth_session_id = p_auth_session_id or s.session_key_hash = v_hash)
  order by (s.auth_session_id = p_auth_session_id) desc, s.created_at desc
  limit 1;

  if v_existing_id is not null and v_existing_revoked_at is not null
     and v_existing_auth_session_id = p_auth_session_id then
    raise exception 'SESSION_ALREADY_REVOKED';
  end if;

  select max(s.created_at) into v_latest_created_at
  from public.zynth_security_sessions s
  where s.user_id = v_user and s.revoked_at is null;

  -- A stale tab cannot reclaim access after a newer login has taken ownership.
  if (v_existing_auth_session_id is distinct from p_auth_session_id
      and v_latest_created_at is not null
      and v_latest_created_at > v_auth_created_at + interval '2 seconds') then
    raise exception 'STALE_LOGIN_SESSION';
  end if;

  if v_existing_id is not null then
    -- Revoke the previous device before reactivating a retained device row.
    update public.zynth_security_sessions
    set revoked_at = now(), current = false, revoke_reason = 'replaced_by_new_device_login'
    where user_id = v_user and revoked_at is null and id <> v_existing_id;
    get diagnostics v_replaced = row_count;

    -- Reuse the persistent device row on a fresh login from that same device.
    update public.zynth_security_sessions
    set session_key_hash = v_hash,
        auth_session_id = p_auth_session_id,
        device_id = p_device_id,
        user_agent = left(p_user_agent, 500),
        expires_at = p_expires_at,
        created_at = now(),
        last_seen_at = now(),
        revoked_at = null,
        revoke_reason = null,
        current = true
    where id = v_existing_id and user_id = v_user;

    v_id := v_existing_id;
  else
    update public.zynth_security_sessions
    set revoked_at = now(), current = false, revoke_reason = 'replaced_by_new_device_login'
    where user_id = v_user and revoked_at is null;
    get diagnostics v_replaced = row_count;

    insert into public.zynth_security_sessions(
      user_id, device_id, session_key_hash, session_family_hash,
      user_agent, expires_at, current, auth_session_id
    )
    values(
      v_user, p_device_id, v_hash, v_hash,
      left(p_user_agent, 500), p_expires_at, true, p_auth_session_id
    )
    returning id into v_id;
  end if;

  if p_device_id is not null then
    update public.zynth_security_devices
    set revoked_at = null, last_seen_at = now(), last_login_at = now()
    where id = p_device_id and user_id = v_user;
  end if;

  update public.zynth_pwa_devices
  set last_seen_at = now()
  where user_id = v_user and token_hash = v_hash and revoked_at is null;

  insert into public.zynth_security_login_events(
    user_id, session_id, device_id, event_type, success, metadata
  )
  values(
    v_user, v_id, p_device_id, 'single_device_session_started', true,
    jsonb_build_object('replaced_sessions', v_replaced)
  );

  with ranked as (
    select id, row_number() over (
      partition by user_id
      order by (revoked_at is null) desc, last_seen_at desc nulls last, created_at desc
    ) as rn
    from public.zynth_security_sessions
    where user_id = v_user
  )
  delete from public.zynth_security_sessions s
  using ranked r
  where s.id = r.id and r.rn > 3;

  with ranked as (
    select d.id, row_number() over (
      partition by d.user_id order by exists (
        select 1 from public.zynth_security_sessions s
        where s.user_id = d.user_id and s.device_id = d.id
          and s.revoked_at is null and s.current = true
      ) desc, (d.revoked_at is null) desc, d.last_seen_at desc nulls last, d.first_seen_at desc
    ) as rn
    from public.zynth_security_devices d
    where d.user_id = v_user
  )
  delete from public.zynth_security_devices d
  using ranked r
  where d.id = r.id and r.rn > 3;

  with ranked as (
    select p.id, row_number() over (
      partition by p.user_id
      order by (p.revoked_at is null) desc, exists (
        select 1 from public.zynth_security_sessions s
        where s.user_id = p.user_id
          and s.session_key_hash = p.token_hash
          and s.revoked_at is null and s.current = true
      ) desc, p.last_seen_at desc nulls last, p.created_at desc
    ) as rn
    from public.zynth_pwa_devices p
    where p.user_id = v_user
  )
  delete from public.zynth_pwa_devices p
  using ranked r
  where p.id = r.id and r.rn > 3;

  return v_id;
end;
$function$;
create or replace function public.zynth_security_validate_auth_session(
  p_auth_session_id uuid,
  p_session_key text default null
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_user uuid := auth.uid();
  v_hash text;
begin
  if v_user is null or p_auth_session_id is null then return false; end if;

  if length(coalesce(p_session_key,'')) >= 20 then
    v_hash := encode(digest(p_session_key, 'sha256'), 'hex');
    update public.zynth_security_sessions
    set auth_session_id = p_auth_session_id
    where user_id = v_user
      and session_key_hash = v_hash
      and auth_session_id is null
      and revoked_at is null
      and current = true;
  end if;

  return exists (
    select 1
    from public.zynth_security_sessions s
    where s.user_id = v_user
      and s.auth_session_id = p_auth_session_id
      and s.revoked_at is null
      and s.current = true
      and (s.expires_at is null or s.expires_at > now())
      and (
        p_session_key is null
        or s.session_key_hash = encode(digest(p_session_key, 'sha256'), 'hex')
      )
      and exists (
        select 1 from public.zynth_pwa_devices p
        where p.user_id = v_user
          and p.token_hash = s.session_key_hash
          and p.revoked_at is null
      )
      and (
        s.device_id is null
        or exists (
          select 1 from public.zynth_security_devices d
          where d.id = s.device_id and d.user_id = v_user and d.revoked_at is null
        )
      )
  );
end;
$function$;

create or replace function public.zynth_security_heartbeat_v2(
  p_session_key text,
  p_auth_session_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_user uuid := auth.uid();
  v_hash text;
  v_updated integer := 0;
begin
  if v_user is null or p_auth_session_id is null or length(coalesce(p_session_key,'')) < 20 then
    return false;
  end if;

  v_hash := encode(digest(p_session_key, 'sha256'), 'hex');

  update public.zynth_security_sessions s
  set last_seen_at = now()
  where s.user_id = v_user
    and s.session_key_hash = v_hash
    and s.auth_session_id = p_auth_session_id
    and s.current = true
    and s.revoked_at is null
    and (s.expires_at is null or s.expires_at > now())
    and exists (
      select 1 from public.zynth_pwa_devices p
      where p.user_id = v_user and p.token_hash = s.session_key_hash and p.revoked_at is null
    )
    and (
      s.device_id is null
      or exists (
        select 1 from public.zynth_security_devices d
        where d.id = s.device_id and d.user_id = v_user and d.revoked_at is null
      )
    );
  get diagnostics v_updated = row_count;

  if v_updated > 0 then
    update public.zynth_security_devices d
    set last_seen_at = now()
    where d.id in (
      select s.device_id from public.zynth_security_sessions s
      where s.user_id = v_user and s.session_key_hash = v_hash
        and s.auth_session_id = p_auth_session_id and s.revoked_at is null
    );
  end if;

  return v_updated > 0;
end;
$function$;

create or replace function public.zynth_security_end_current_session(
  p_session_key text,
  p_auth_session_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_user uuid := auth.uid();
  v_hash text;
  v_session_id uuid;
begin
  if v_user is null or p_auth_session_id is null or length(coalesce(p_session_key,'')) < 20 then
    return false;
  end if;

  v_hash := encode(digest(p_session_key, 'sha256'), 'hex');

  update public.zynth_security_sessions
  set revoked_at = now(), current = false, revoke_reason = 'user_signed_out'
  where user_id = v_user
    and session_key_hash = v_hash
    and auth_session_id = p_auth_session_id
    and revoked_at is null
  returning id into v_session_id;

  if v_session_id is null then return false; end if;

  insert into public.zynth_security_login_events(
    user_id, session_id, event_type, success, metadata
  )
  values(v_user, v_session_id, 'session_signed_out', true, jsonb_build_object('reason','user_signed_out'));

  return true;
end;
$function$;

-- Keep legacy RPC entry points safe for already-open clients: they must never reactivate a revoked session.
create or replace function public.zynth_security_register_session(
  p_session_key text,
  p_device_id uuid,
  p_user_agent text default null,
  p_ip_hash text default null,
  p_ip_country text default null,
  p_ip_region text default null,
  p_ip_city text default null,
  p_session_family text default null,
  p_expires_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_auth_session_id uuid;
begin
  v_auth_session_id := nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'session_id', '')::uuid;
  return public.zynth_security_register_session_v2(
    p_session_key, p_device_id, v_auth_session_id, p_user_agent, p_expires_at
  );
end;
$function$;

create or replace function public.zynth_security_heartbeat(p_session_key text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_auth_session_id uuid;
begin
  v_auth_session_id := nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'session_id', '')::uuid;
  return public.zynth_security_heartbeat_v2(p_session_key, v_auth_session_id);
end;
$function$;

-- Return only the latest three session records, devices, sign-in events and alerts to the user.
create or replace function public.zynth_security_center()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_user uuid := auth.uid();
  pin_exists boolean := false;
  pin_locked_until timestamptz;
  pin_changed_at timestamptz;
  alert_count integer := 0;
  security_status text := 'GOOD';
begin
  if v_user is null then raise exception 'AUTHENTICATION_REQUIRED'; end if;

  select true, locked_until, last_changed_at
    into pin_exists, pin_locked_until, pin_changed_at
  from public.zynth_withdrawal_pins
  where user_id = v_user;

  select count(*) into alert_count
  from (
    select 1 from public.zynth_security_login_events e
    where e.user_id = v_user and e.success = false
      and e.created_at > now() - interval '30 days' and coalesce(e.risk_score,0) >= 50
    union all
    select 1 from public.zynth_withdrawal_security_events e
    where e.user_id = v_user and coalesce(e.risk_score,0) >= 50
      and e.created_at > now() - interval '30 days'
  ) q;

  if alert_count > 0 or (pin_locked_until is not null and pin_locked_until > now()) then
    security_status := 'REVIEW';
  end if;

  return jsonb_build_object(
    'security_status', security_status,
    'security_status_label', case when security_status = 'GOOD' then 'GOOD' else 'REVIEW REQUIRED' end,
    'security_alert_count', alert_count,
    'withdrawal_pin', jsonb_build_object(
      'configured', coalesce(pin_exists,false),
      'locked_until', pin_locked_until,
      'last_changed_at', pin_changed_at
    ),
    'devices', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id, 'device_name', d.device_name, 'device_type', d.device_type,
        'os_name', d.os_name, 'os_version', d.os_version,
        'browser_name', d.browser_name, 'browser_version', d.browser_version,
        'app_mode', d.app_mode, 'first_seen_at', d.first_seen_at,
        'last_seen_at', d.last_seen_at, 'last_login_at', d.last_login_at,
        'revoked_at', d.revoked_at, 'trusted_at', d.trusted_at
      ) order by d.last_seen_at desc), '[]'::jsonb)
      from (
        select * from public.zynth_security_devices
        where user_id = v_user
        order by last_seen_at desc nulls last
        limit 3
      ) d
    ),
    'sessions', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'device_id', s.device_id,
        'device_type', coalesce(d.device_type,'desktop'),
        'os_name', coalesce(d.os_name,'Unknown OS'),
        'browser_name', coalesce(d.browser_name,'Browser'),
        'app_mode', coalesce(d.app_mode,'web'),
        'created_at', s.created_at, 'last_seen_at', s.last_seen_at,
        'expires_at', s.expires_at, 'current', s.current,
        'revoked_at', s.revoked_at, 'revoke_reason', s.revoke_reason,
        'active', (s.revoked_at is null and (s.expires_at is null or s.expires_at > now()))
      ) order by s.last_seen_at desc), '[]'::jsonb)
      from (
        select * from public.zynth_security_sessions
        where user_id = v_user
        order by last_seen_at desc nulls last, created_at desc
        limit 3
      ) s
      left join public.zynth_security_devices d on d.id = s.device_id
    ),
    'events', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'event_type', e.event_type, 'success', e.success,
        'created_at', e.created_at, 'failure_reason', e.failure_reason,
        'risk_score', e.risk_score, 'device_id', e.device_id
      ) order by e.created_at desc), '[]'::jsonb)
      from (
        select id, event_type, success, created_at, failure_reason, risk_score, device_id
        from public.zynth_security_login_events
        where user_id = v_user
        order by created_at desc
        limit 3
      ) e
    ),
    'alerts', (
      select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb)
      from (
        select e.id, 'login'::text source, e.event_type, e.created_at, e.risk_score, e.failure_reason
        from public.zynth_security_login_events e
        where e.user_id = v_user and e.success = false and e.created_at > now() - interval '30 days'
        union all
        select e.id, 'withdrawal'::text source, e.event_type, e.created_at, e.risk_score,
               nullif(e.metadata ->> 'reason','')
        from public.zynth_withdrawal_security_events e
        where e.user_id = v_user and coalesce(e.risk_score,0) >= 50
          and e.created_at > now() - interval '30 days'
        order by created_at desc
        limit 3
      ) x
    )
  );
end;
$function$;

revoke all on function public.zynth_security_register_session_v2(text, uuid, uuid, text, timestamptz) from public, anon;
revoke all on function public.zynth_security_end_current_session(text, uuid) from public, anon;
grant execute on function public.zynth_security_end_current_session(text, uuid) to authenticated;
revoke all on function public.zynth_security_validate_auth_session(uuid, text) from public, anon;
revoke all on function public.zynth_security_heartbeat_v2(text, uuid) from public, anon;
grant execute on function public.zynth_security_register_session_v2(text, uuid, uuid, text, timestamptz) to authenticated;
grant execute on function public.zynth_security_validate_auth_session(uuid, text) to authenticated;
grant execute on function public.zynth_security_heartbeat_v2(text, uuid) to authenticated;

-- Refresh PostgREST's function metadata immediately after the migration commits.
notify pgrst, 'reload schema';
