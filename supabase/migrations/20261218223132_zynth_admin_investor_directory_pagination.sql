create or replace function public.admin_users_list(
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
  if auth.uid() is null or not public.zynth_has_role(auth.uid(), 'admin') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;

  p_limit := least(greatest(coalesce(p_limit, 50), 1), 100);
  p_offset := greatest(coalesce(p_offset, 0), 0);

  with filtered as materialized (
    select
      u.id, u.email, u.full_name, u.role, u.kyc_verified, u.account_status,
      u.main_wallet_balance, u.locked_vault_balance, u.created_at, u.updated_at,
      au.last_sign_in_at,
      (select count(*) from public.zynth_investments i where i.user_id = u.id) investment_count,
      (select count(*) from public.zynth_investments i where i.user_id = u.id and i.status = 'active') active_investments,
      (select coalesce(sum(i.current_value), 0) from public.zynth_investments i where i.user_id = u.id and i.status = 'active') portfolio_value,
      (select coalesce(sum(t.amount), 0) from public.transactions t where t.user_id = u.id and t.type = 'deposit' and t.status = 'completed') total_deposited,
      (select coalesce(sum(t.amount), 0) from public.transactions t where t.user_id = u.id and t.type = 'withdrawal' and t.status = 'completed') total_withdrawn,
      (select count(*) from public.withdrawal_requests w where w.user_id = u.id and w.status in ('pending', 'under_review', 'processing')) pending_withdrawals
    from public.users u
    left join auth.users au on au.id = u.id
    where private.zynth_has_qualified_investment(u.id)
      and (nullif(trim(p_search), '') is null or u.email ilike '%' || trim(p_search) || '%'
        or coalesce(u.full_name, '') ilike '%' || trim(p_search) || '%'
        or u.id::text ilike '%' || trim(p_search) || '%')
      and (nullif(trim(p_status), '') is null or u.account_status = p_status)
      and (nullif(trim(p_kyc), '') is null
        or (p_kyc = 'verified' and u.kyc_verified)
        or (p_kyc = 'unverified' and not u.kyc_verified))
  ),
  paged as (
    select * from filtered
    order by created_at desc
    limit p_limit offset p_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'items', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.created_at desc) from paged p
    ), '[]'::jsonb)
  ) into result;

  return coalesce(result, jsonb_build_object('total', 0, 'items', '[]'::jsonb));
end;
$function$;
