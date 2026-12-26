-- Atomically revoke every previous installed-app credential/device when a
-- newer device claims the single active ZYNTH session. The currently
-- registering credential is the only one retained.
CREATE OR REPLACE FUNCTION public.zynth_security_register_session_v2(
  p_session_key text,
  p_device_id uuid,
  p_auth_session_id uuid,
  p_user_agent text DEFAULT NULL::text,
  p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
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

  -- Revoke every previous install credential and old device record in the
  -- same transaction as session replacement. Keep only the credential being
  -- registered now; no stale install can pass the PWA gate afterward.
  update public.zynth_pwa_devices
  set revoked_at = now()
  where user_id = v_user
    and revoked_at is null
    and token_hash <> v_hash;

  update public.zynth_security_devices d
  set revoked_at = now()
  where d.user_id = v_user
    and d.revoked_at is null
    and d.id is distinct from p_device_id
    and exists (
      select 1 from public.zynth_security_sessions s
      where s.user_id = v_user
        and s.device_id = d.id
        and s.revoked_at is null
        and s.current = true
    );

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
