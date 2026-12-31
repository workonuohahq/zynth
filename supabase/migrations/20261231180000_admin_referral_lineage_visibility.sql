-- Admin-only referral lineage visibility. This is read-only and does not rewrite attribution.
create or replace function public.zynth_admin_referral_lineage(
  p_admin_id uuid,
  p_user_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_parent_id uuid;
  v_current_id uuid;
  v_seen uuid[];
  v_chain jsonb;
  v_direct jsonb;
  v_result jsonb := '{}'::jsonb;
  v_source text;
  v_at timestamptz;
  v_depth integer;
begin
  if auth.uid() is null
     or auth.uid() <> p_admin_id
     or not public.zynth_has_role(p_admin_id, 'admin')
     or not exists(select 1 from public.users where id=p_admin_id and account_status='active') then
    raise exception 'ADMIN_AUTHORIZATION_REQUIRED';
  end if;

  foreach v_user_id in array coalesce(p_user_ids, '{}'::uuid[]) loop
    v_parent_id := null;
    v_source := 'direct_referral';
    v_at := null;

    select u.referred_by, u.created_at
      into v_parent_id, v_at
    from public.users u
    where u.id = v_user_id;

    if v_parent_id is null then
      select a.zpa_id, a.attributed_at
        into v_parent_id, v_at
      from public.zynth_zpa_acquisitions a
      where a.investor_id = v_user_id
      order by a.attributed_at asc
      limit 1;
      if v_parent_id is not null then v_source := 'zpa_acquisition'; end if;
    end if;

    v_direct := null;
    v_chain := '[]'::jsonb;
    v_seen := array[v_user_id];
    v_current_id := v_parent_id;
    v_depth := 0;

    while v_current_id is not null and v_depth < 12 and not (v_current_id = any(v_seen)) loop
      v_depth := v_depth + 1;
      v_seen := array_append(v_seen, v_current_id);

      select jsonb_build_object(
        'id', u.id,
        'full_name', u.full_name,
        'email', u.email,
        'account_status', u.account_status,
        'role', case
          when public.zynth_has_role(u.id,'lead_zpa') then 'Lead ZPA'
          when public.zynth_has_role(u.id,'zpa') then 'ZPA'
          when public.zynth_has_role(u.id,'admin') then 'Administrator'
          when public.zynth_has_role(u.id,'trader') then 'Trader'
          when private.zynth_has_qualified_investment(u.id) then 'Investor'
          else 'Member'
        end
      )
      into v_direct
      from public.users u
      where u.id = v_current_id;

      if v_direct is null then exit; end if;
      v_chain := v_chain || jsonb_build_array(v_direct);

      select u.referred_by into v_current_id
      from public.users u
      where u.id = (v_direct->>'id')::uuid;
    end loop;

    v_result := v_result || jsonb_build_object(
      v_user_id::text,
      jsonb_build_object(
        'inviter', case when jsonb_array_length(v_chain)>0 then v_chain->0 else null end,
        'chain', v_chain,
        'source', case when v_parent_id is null then 'direct_registration' else v_source end,
        'attributed_at', v_at,
        'chain_truncated', v_depth >= 12
      )
    );
  end loop;

  return v_result;
end;
$function$;

revoke all on function public.zynth_admin_referral_lineage(uuid,uuid[]) from public, anon;
grant execute on function public.zynth_admin_referral_lineage(uuid,uuid[]) to authenticated;
