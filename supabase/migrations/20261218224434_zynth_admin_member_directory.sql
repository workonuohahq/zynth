create or replace function public.admin_members_list(
  p_search text default null,
  p_status text default null,
  p_kyc text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = 'public', 'pg_temp'
as $function$
declare
  result jsonb;
begin
  if auth.uid() is null
     or not public.zynth_has_role(auth.uid(), 'admin')
     or not exists (
       select 1 from public.users
       where id = auth.uid() and account_status = 'active'
     ) then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;

  p_limit := least(greatest(coalesce(p_limit, 50), 1), 100);
  p_offset := greatest(coalesce(p_offset, 0), 0);

  with filtered as materialized (
    select
      u.id,
      u.email,
      u.full_name,
      u.role,
      u.kyc_verified,
      u.account_status,
      u.created_at,
      au.last_sign_in_at
    from public.users u
    left join auth.users au on au.id = u.id
    where u.role::text = 'user'
      and not private.zynth_has_qualified_investment(u.id)
      and not exists (
        select 1
        from public.zynth_user_roles ur
        join public.zynth_roles r on r.id = ur.role_id
        where ur.user_id = u.id
          and ur.is_active
          and r.is_active
          and r.key in ('admin', 'trader', 'zpa', 'lead_zpa')
          and (ur.expires_at is null or ur.expires_at > pg_catalog.now())
      )
      and (
        nullif(trim(p_search), '') is null
        or coalesce(u.email, '') ilike '%' || trim(p_search) || '%'
        or coalesce(u.full_name, '') ilike '%' || trim(p_search) || '%'
        or u.id::text ilike '%' || trim(p_search) || '%'
      )
      and (nullif(trim(p_status), '') is null or u.account_status = p_status)
      and (
        nullif(trim(p_kyc), '') is null
        or (p_kyc = 'verified' and u.kyc_verified)
        or (p_kyc = 'unverified' and not u.kyc_verified)
      )
  ),
  paged as (
    select *
    from filtered
    order by created_at desc, id
    limit p_limit offset p_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'active_total', (select count(*) from filtered where account_status = 'active'),
    'verified_total', (select count(*) from filtered where kyc_verified),
    'items', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.created_at desc, p.id)
      from paged p
    ), '[]'::jsonb)
  ) into result;

  return coalesce(result, jsonb_build_object(
    'total', 0,
    'active_total', 0,
    'verified_total', 0,
    'items', '[]'::jsonb
  ));
end;
$function$;

revoke all on function public.admin_members_list(text, text, text, integer, integer)
  from public, anon;
grant execute on function public.admin_members_list(text, text, text, integer, integer)
  to authenticated;
