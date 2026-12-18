create or replace function public.zynth_get_my_roles(p_user_id uuid)
returns text[]
language plpgsql
security definer
set search_path = 'public', 'pg_temp'
as $function$
declare
  v_roles text[];
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    return '{}'::text[];
  end if;

  perform private.zynth_sync_investor_role(p_user_id);

  select coalesce(array_agg(x.key order by x.sort_order, x.key), '{}'::text[])
  into v_roles
  from (
    select role_rows.key, min(role_rows.sort_order) as sort_order
    from (
      select r.key, r.sort_order
      from public.zynth_user_roles ur
      join public.zynth_roles r on r.id = ur.role_id
      where ur.user_id = p_user_id
        and ur.is_active and r.is_active
        and (ur.expires_at is null or ur.expires_at > pg_catalog.now())
      union all
      select u.role::text, 999
      from public.users u
      where u.id = p_user_id and u.role::text <> 'user'
    ) role_rows
    group by role_rows.key
  ) x;

  return coalesce(v_roles, '{}'::text[]);
end;
$function$;
