-- ZYNTH investor qualification and automatic role enforcement.
-- Qualification follows the ZPA rule: the configured minimum investment,
-- the configured ten-day period, no redemption during that period, and an
-- investment position that remains active.

create or replace function private.zynth_has_qualified_investment(p_user_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select coalesce(exists (
    select 1
    from public.users u
    join public.zynth_investments i on i.user_id = u.id
    join public.zynth_zpa_settings s on s.id = '00000000-0000-0000-0000-000000000001'
    where u.id = p_user_id and u.account_status = 'active'
      and i.status = 'active'
      and i.principal >= coalesce(s.minimum_qualifying_investment, 0)
      and coalesce(i.invested_at, i.created_at) <= pg_catalog.now()
        - pg_catalog.make_interval(days => greatest(coalesce(s.qualification_period_days, 10), 0))
      and not exists (
        select 1 from public.zynth_investment_events ev
        where ev.investment_id = i.id and ev.event_type = 'redeemed'
          and ev.created_at >= coalesce(i.invested_at, i.created_at)
          and ev.created_at < coalesce(i.invested_at, i.created_at)
            + pg_catalog.make_interval(days => greatest(coalesce(s.qualification_period_days, 10), 0))
      )
  ), false);
$function$;
revoke all on function private.zynth_has_qualified_investment(uuid) from public, anon, authenticated, service_role;

create or replace function private.zynth_sync_investor_role(p_user_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $function$
declare
  v_role_id uuid;
  v_qualified boolean;
  v_was_active boolean;
  v_period integer;
  v_minimum numeric;
begin
  if p_user_id is null or private.is_protected_admin(p_user_id) then return false; end if;
  select id into v_role_id from public.zynth_roles where key = 'investor' and is_active;
  if v_role_id is null then raise exception 'INVESTOR_ROLE_NOT_CONFIGURED'; end if;
  select coalesce(qualification_period_days, 10), coalesce(minimum_qualifying_investment, 0)
    into v_period, v_minimum
  from public.zynth_zpa_settings where id = '00000000-0000-0000-0000-000000000001';
  v_qualified := private.zynth_has_qualified_investment(p_user_id);
  select exists (
    select 1 from public.zynth_user_roles ur
    where ur.user_id = p_user_id and ur.role_id = v_role_id and ur.is_active
      and (ur.expires_at is null or ur.expires_at > pg_catalog.now())
  ) into v_was_active;

  if v_qualified then
    insert into public.zynth_user_roles(user_id, role_id, assigned_by, is_active, assigned_at, expires_at)
    values (p_user_id, v_role_id, null, true, pg_catalog.now(), null)
    on conflict (user_id, role_id) do update
      set is_active = true, assigned_by = null, expires_at = null,
          assigned_at = case
            when not public.zynth_user_roles.is_active
              or (public.zynth_user_roles.expires_at is not null and public.zynth_user_roles.expires_at <= pg_catalog.now())
            then pg_catalog.now() else public.zynth_user_roles.assigned_at end;
  else
    update public.zynth_user_roles set is_active = false, expires_at = null
    where user_id = p_user_id and role_id = v_role_id and is_active;
  end if;

  if v_qualified and not v_was_active then
    insert into public.audit_logs(actor_user_id, action, target_type, target_id, metadata)
    values (null, 'investor.role_auto_assigned', 'user', p_user_id,
      jsonb_build_object('qualification_period_days', coalesce(v_period, 10),
        'minimum_qualifying_investment', coalesce(v_minimum, 0),
        'reason', 'Active investment completed the ZPA qualification period.'));
  elsif not v_qualified and v_was_active then
    insert into public.audit_logs(actor_user_id, action, target_type, target_id, metadata)
    values (null, 'investor.role_auto_revoked', 'user', p_user_id,
      jsonb_build_object('qualification_period_days', coalesce(v_period, 10),
        'minimum_qualifying_investment', coalesce(v_minimum, 0),
        'reason', 'No active investment currently meets the ZPA qualification rule.'));
  end if;
  return v_qualified;
end;
$function$;
revoke all on function private.zynth_sync_investor_role(uuid) from public, anon, authenticated, service_role;

create or replace function public.zynth_sync_investor_roles()
returns jsonb language plpgsql security definer set search_path = 'public', 'pg_temp'
as $function$
declare
  v_user_id uuid;
  v_before boolean;
  v_after boolean;
  v_assigned integer := 0;
  v_revoked integer := 0;
  v_qualified integer := 0;
begin
  for v_user_id in select id from public.users loop
    select exists (
      select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id = ur.role_id
      where ur.user_id = v_user_id and r.key = 'investor' and r.is_active and ur.is_active
        and (ur.expires_at is null or ur.expires_at > pg_catalog.now())
    ) into v_before;
    v_after := private.zynth_sync_investor_role(v_user_id);
    if v_after then
      v_qualified := v_qualified + 1;
      if not v_before then v_assigned := v_assigned + 1; end if;
    elsif v_before then v_revoked := v_revoked + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'qualified_users', v_qualified,
    'assigned', v_assigned, 'revoked', v_revoked);
end;
$function$;
revoke all on function public.zynth_sync_investor_roles() from public, anon, authenticated;
grant execute on function public.zynth_sync_investor_roles() to service_role;

create or replace function public.zynth_get_my_roles(p_user_id uuid)
returns text[] language plpgsql security definer set search_path = 'public', 'pg_temp'
as $function$
declare v_roles text[];
begin
  if auth.uid() is null or auth.uid() <> p_user_id then return '{}'::text[]; end if;
  perform private.zynth_sync_investor_role(p_user_id);
  select coalesce(array_agg(x.key order by x.sort_order, x.key), '{}'::text[]) into v_roles
  from (
    select distinct r.key, r.sort_order
    from public.zynth_user_roles ur join public.zynth_roles r on r.id = ur.role_id
    where ur.user_id = p_user_id and ur.is_active and r.is_active
      and (ur.expires_at is null or ur.expires_at > pg_catalog.now())
    union all
    select u.role::text, 999 from public.users u
    where u.id = p_user_id and u.role::text <> 'user'
  ) x;
  return coalesce(v_roles, '{}'::text[]);
end;
$function$;

create or replace function public.zynth_has_role(p_user_id uuid, p_role_key text)
returns boolean language plpgsql security definer set search_path = ''
as $function$
declare v_has_role boolean;
begin
  if p_user_id is null or p_role_key is null then return false; end if;
  if auth.uid() is not null and p_user_id is distinct from auth.uid() then return false; end if;
  if p_role_key = 'investor' then
    perform private.zynth_sync_investor_role(p_user_id);
    return private.zynth_has_qualified_investment(p_user_id);
  end if;
  if not exists (select 1 from public.users u where u.id = p_user_id and u.account_status = 'active') then
    return false;
  end if;
  if not exists (select 1 from public.zynth_roles r where r.key = p_role_key and r.is_active) then
    return false;
  end if;
  select exists (
    select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id = ur.role_id
    where ur.user_id = p_user_id and r.key = p_role_key and r.is_active and ur.is_active
      and (ur.expires_at is null or ur.expires_at > pg_catalog.now())
  ) or exists (
    select 1 from public.users u where u.id = p_user_id and u.role::text = p_role_key
  ) into v_has_role;
  if not v_has_role then return false; end if;
  if p_role_key = 'trader' and exists (
    select 1 from public.zynth_trader_profiles tp
    where tp.user_id = p_user_id and tp.status <> 'active'
  ) then return false; end if;
  return true;
end;
$function$;

create or replace function public.zynth_admin_get_user_roles(p_admin_id uuid, p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = 'public', 'pg_temp'
as $function$
begin
  if auth.uid() is null or auth.uid() <> p_admin_id
    or not public.zynth_has_role(auth.uid(), 'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  perform private.zynth_sync_investor_role(p_user_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object('key', x.key, 'name', x.name,
      'description', x.description, 'assignment_policy', x.assignment_policy,
      'is_active', true, 'assigned_at', x.assigned_at, 'expires_at', x.expires_at)
      order by x.sort_order, x.key)
    from (
      select r.key, r.name, r.description, r.assignment_policy, ur.assigned_at, ur.expires_at, r.sort_order
      from public.zynth_user_roles ur join public.zynth_roles r on r.id = ur.role_id
      where ur.user_id = p_user_id and ur.is_active and r.is_active
        and (ur.expires_at is null or ur.expires_at > pg_catalog.now())
      union all
      select r.key, r.name, r.description, r.assignment_policy, null::timestamptz, null::timestamptz, r.sort_order
      from public.users u join public.zynth_roles r on r.key = u.role::text and r.is_active
      where u.id = p_user_id and u.role::text <> 'user'
        and not exists (
          select 1 from public.zynth_user_roles ur
          where ur.user_id = p_user_id and ur.role_id = r.id and ur.is_active
            and (ur.expires_at is null or ur.expires_at > pg_catalog.now())
        )
    ) x
  ), '[]'::jsonb);
end;
$function$;

create or replace function public.zynth_admin_user_roles_map(p_admin_id uuid, p_user_ids uuid[])
returns jsonb language plpgsql security definer set search_path = 'public', 'pg_temp'
as $function$
declare v_user_id uuid;
begin
  if auth.uid() is null or auth.uid() <> p_admin_id
    or not public.zynth_has_role(auth.uid(), 'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  for v_user_id in select distinct unnest(coalesce(p_user_ids, '{}'::uuid[])) loop
    perform private.zynth_sync_investor_role(v_user_id);
  end loop;
  return coalesce((
    select jsonb_object_agg(x.user_id::text, x.roles)
    from (
      select u.id as user_id,
        coalesce(jsonb_agg(jsonb_build_object('key', rr.key, 'name', rr.name)
          order by rr.sort_order, rr.key) filter (where rr.key is not null), '[]'::jsonb) as roles
      from public.users u
      left join lateral (
        select r.key, r.name, r.sort_order
        from public.zynth_user_roles ur join public.zynth_roles r on r.id = ur.role_id
        where ur.user_id = u.id and ur.is_active and r.is_active
          and (ur.expires_at is null or ur.expires_at > pg_catalog.now())
        union all
        select r.key, r.name, r.sort_order from public.zynth_roles r
        where r.key = (select u2.role::text from public.users u2 where u2.id = u.id)
          and r.is_active and u.role::text <> 'user'
          and not exists (
            select 1 from public.zynth_user_roles ur
            where ur.user_id = u.id and ur.role_id = r.id and ur.is_active
              and (ur.expires_at is null or ur.expires_at > pg_catalog.now())
          )
      ) rr on true
      where u.id = any(coalesce(p_user_ids, '{}'::uuid[]))
      group by u.id
    ) x
  ), '{}'::jsonb);
end;
$function$;

create or replace function public.zynth_admin_set_user_roles(p_admin_id uuid, p_user_id uuid, p_role_keys text[])
returns jsonb language plpgsql security definer set search_path = 'public', 'pg_temp'
as $function$
declare
  k text; v_role_id uuid; old_keys text[]; new_keys text[];
  target_is_admin boolean; actor_is_admin boolean; v_zpa_code text;
begin
  if auth.uid() is null or auth.uid() <> p_admin_id
    or not public.zynth_has_role(auth.uid(), 'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  if not exists(select 1 from public.users where id = p_user_id) then raise exception 'USER_NOT_FOUND'; end if;
  if p_role_keys is null or coalesce(array_length(p_role_keys, 1), 0) = 0 then
    raise exception 'AT_LEAST_ONE_ROLE_REQUIRED';
  end if;
  perform private.zynth_sync_investor_role(p_user_id);
  select coalesce(array_agg(r.key order by r.key), '{}'::text[]) into old_keys
  from public.zynth_user_roles ur join public.zynth_roles r on r.id = ur.role_id
  where ur.user_id = p_user_id and ur.is_active;
  select coalesce(array_agg(distinct lower(trim(x)) order by lower(trim(x))), '{}'::text[])
    into new_keys
  from unnest(p_role_keys) x
  where lower(trim(x)) <> ''
    and exists(select 1 from public.zynth_roles r where r.key = lower(trim(x)) and r.is_active);
  if coalesce(array_length(new_keys, 1), 0) <> coalesce(array_length(p_role_keys, 1), 0) then
    raise exception 'INVALID_ROLE_SELECTED';
  end if;
  if ('investor' = any(old_keys)) is distinct from ('investor' = any(new_keys)) then
    raise exception 'INVESTOR_ROLE_IS_AUTOMATIC_ONLY';
  end if;
  if 'investor' = any(new_keys) and not private.zynth_has_qualified_investment(p_user_id) then
    raise exception 'INVESTOR_NOT_QUALIFIED';
  end if;
  actor_is_admin := public.zynth_has_role(auth.uid(), 'admin');
  target_is_admin := 'admin' = any(new_keys);
  if p_user_id = auth.uid() and not target_is_admin then raise exception 'CANNOT_REMOVE_ADMIN_ACCESS_FROM_SELF'; end if;
  delete from public.zynth_user_roles where user_id = p_user_id;
  foreach k in array new_keys loop
    select id into v_role_id from public.zynth_roles where key = k;
    insert into public.zynth_user_roles(user_id, role_id, assigned_by, is_active)
    values(p_user_id, v_role_id, auth.uid(), true);
  end loop;
  update public.users set role = (case
    when 'admin' = any(new_keys) then 'admin'::user_role
    when 'trader' = any(new_keys) then 'trader'::user_role
    when 'zpa' = any(new_keys) then 'zpa'::user_role
    else 'user'::user_role end), updated_at = pg_catalog.now()
  where id = p_user_id;
  if 'zpa' = any(new_keys) then
    select c.code into v_zpa_code from public.zynth_zpa_codes c where c.zpa_id = p_user_id limit 1;
    if v_zpa_code is null then
      v_zpa_code := 'ZPA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
      insert into public.zynth_zpa_codes(zpa_id, code, active) values(p_user_id, v_zpa_code, true);
    else
      update public.zynth_zpa_codes set active = true, updated_at = pg_catalog.now() where zpa_id = p_user_id;
    end if;
  end if;
  insert into public.audit_logs(actor_user_id, action, target_type, target_id, metadata)
  values(auth.uid(), 'user.roles_changed', 'user', p_user_id,
    jsonb_build_object('from', old_keys, 'to', new_keys, 'zpa_code', v_zpa_code));
  return jsonb_build_object('ok', true, 'user_id', p_user_id, 'roles', new_keys, 'zpa_code', v_zpa_code);
end;
$function$;

create or replace function public.admin_users_list(
  p_search text default null, p_status text default null, p_kyc text default null,
  p_limit integer default 50, p_offset integer default 0
)
returns jsonb language plpgsql security definer set search_path = 'public', 'pg_temp'
as $function$
declare result jsonb;
begin
  if auth.uid() is null or not public.zynth_has_role(auth.uid(), 'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;
  p_limit := least(greatest(coalesce(p_limit, 50), 1), 100);
  p_offset := greatest(coalesce(p_offset, 0), 0);
  select jsonb_build_object('total', count(*) over(),
    'items', jsonb_agg(to_jsonb(x) order by x.created_at desc)) into result
  from (
    select u.id, u.email, u.full_name, u.role, u.kyc_verified, u.account_status,
      u.main_wallet_balance, u.locked_vault_balance, u.created_at, u.updated_at, au.last_sign_in_at,
      (select count(*) from public.zynth_investments i where i.user_id = u.id) investment_count,
      (select count(*) from public.zynth_investments i where i.user_id = u.id and i.status = 'active') active_investments,
      (select coalesce(sum(i.current_value), 0) from public.zynth_investments i where i.user_id = u.id and i.status = 'active') portfolio_value,
      (select coalesce(sum(t.amount), 0) from public.transactions t where t.user_id = u.id and t.type = 'deposit' and t.status = 'completed') total_deposited,
      (select coalesce(sum(t.amount), 0) from public.transactions t where t.user_id = u.id and t.type = 'withdrawal' and t.status = 'completed') total_withdrawn,
      (select count(*) from public.withdrawal_requests w where w.user_id = u.id and w.status in ('pending', 'under_review', 'processing')) pending_withdrawals
    from public.users u left join auth.users au on au.id = u.id
    where private.zynth_has_qualified_investment(u.id)
      and (nullif(trim(p_search), '') is null or u.email ilike '%' || trim(p_search) || '%'
        or coalesce(u.full_name, '') ilike '%' || trim(p_search) || '%' or u.id::text ilike '%' || trim(p_search) || '%')
      and (nullif(trim(p_status), '') is null or u.account_status = p_status)
      and (nullif(trim(p_kyc), '') is null
        or (p_kyc = 'verified' and u.kyc_verified) or (p_kyc = 'unverified' and not u.kyc_verified))
    order by u.created_at desc limit p_limit offset p_offset
  ) x;
  return coalesce(result, jsonb_build_object('total', 0, 'items', '[]'::jsonb));
end;
$function$;

create or replace function public.zynth_get_or_create_referral_code(p_user_id uuid)
returns text language plpgsql security definer set search_path = 'public', 'pg_temp'
as $function$
declare v_code text; v_prefix text;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then raise exception 'AUTHORIZATION_REQUIRED'; end if;
  perform private.zynth_sync_investor_role(p_user_id);
  if not private.zynth_has_qualified_investment(p_user_id) then raise exception 'INVESTOR_ACCESS_REQUIRED'; end if;
  select code into v_code from public.zynth_referral_codes
  where user_id = p_user_id and active = true limit 1;
  if v_code is not null then return v_code; end if;
  select code_prefix into v_prefix from public.zynth_referral_settings
  where id = '00000000-0000-0000-0000-000000000001';
  loop
    v_code := upper(coalesce(v_prefix, 'ZYNTH')) || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    begin
      insert into public.zynth_referral_codes(user_id, code) values(p_user_id, v_code);
      return v_code;
    exception when unique_violation then null;
    end;
  end loop;
end;
$function$;

update public.zynth_roles set assignment_policy = 'automatic_only',
  description = 'Automatically granted when an active investment meets the ZPA qualification period and minimum investment rules.'
where key = 'investor';

do $schedule$
declare v_job record;
begin
  for v_job in select jobid from cron.job where jobname = 'zynth-investor-role-sync' loop
    perform cron.unschedule(v_job.jobid);
  end loop;
  perform cron.schedule('zynth-investor-role-sync', '*/15 * * * *',
    'select public.zynth_sync_investor_roles();');
end;
$schedule$;

select public.zynth_sync_investor_roles();
