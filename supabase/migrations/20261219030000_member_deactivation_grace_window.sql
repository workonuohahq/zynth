create or replace function public.zynth_process_member_deactivation(p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_item record;
  v_user public.users%rowtype;
  v_recipients uuid[];
  v_notices integer := 0;
  v_deactivated integer := 0;
  v_skipped integer := 0;
  v_checked integer := 0;
  v_now timestamptz := now();
begin
  if p_secret is null or not exists (
    select 1 from public.zynth_member_deactivation_cron_auth
    where id=true and secret_hash=encode(extensions.digest(convert_to(p_secret,'UTF8'),'sha256'),'hex')
  ) then
    raise exception 'unauthorized';
  end if;

  for v_item in
    select * from public.zynth_member_deactivation_schedule
    where (status='pending' and notice_at<=v_now) or (status='notice' and deactivate_at<=v_now)
    order by notice_at
    for update skip locked
    limit 500
  loop
    v_checked := v_checked + 1;
    select * into v_user from public.users where id=v_item.user_id for update;
    if not found or v_user.account_status <> 'active'
      or coalesce(v_user.main_wallet_balance,0) <> 0
      or coalesce(v_user.locked_vault_balance,0) <> 0
      or exists (
        select 1 from public.zynth_user_roles ur join public.zynth_roles r on r.id=ur.role_id
        where ur.user_id=v_item.user_id and ur.is_active and r.is_active
          and r.key in ('admin','zpa','lead_zpa','investor','trader')
      )
      or exists (select 1 from public.zynth_investments where user_id=v_item.user_id)
      or exists (select 1 from public.transactions where user_id=v_item.user_id)
      or exists (select 1 from public.deposit_requests where user_id=v_item.user_id)
      or exists (select 1 from public.withdrawal_requests where user_id=v_item.user_id)
      or exists (select 1 from public.zynth_kyc_profiles where user_id=v_item.user_id)
    then
      update public.zynth_member_deactivation_schedule
      set status='skipped',skip_reason='eligibility_changed_or_existing_activity',updated_at=v_now
      where user_id=v_item.user_id and status in ('pending','notice');
      v_skipped := v_skipped + 1;
      continue;
    end if;

    select coalesce(array_agg(distinct recipient_id),array[]::uuid[]) into v_recipients
    from (
      select referrer_id as recipient_id from public.zynth_referrals where referred_user_id=v_item.user_id
      union
      select zpa_id from public.zynth_zpa_acquisitions where investor_id=v_item.user_id
      union
      select attributed_lead_zpa_id from public.zynth_zpa_acquisitions where investor_id=v_item.user_id
      union
      select c.zpa_id from public.zynth_zpa_attribution_events e
        join public.zynth_zpa_codes c on c.code=e.zpa_code
        where e.user_id=v_item.user_id and e.status='processed'
      union
      select a.lead_zpa_id from public.zynth_zpa_attribution_events e
        join public.zynth_zpa_codes c on c.code=e.zpa_code
        join public.zynth_zpa_lead_assignments a on a.zpa_id=c.zpa_id and a.status='active'
        where e.user_id=v_item.user_id and e.status='processed'
      union
      select ur.user_id from public.zynth_user_roles ur
        join public.zynth_roles r on r.id=ur.role_id
        where r.key='admin' and r.is_active and ur.is_active
    ) recipients
    where recipient_id is not null and recipient_id<>v_item.user_id;

    if v_item.status='pending' then
      v_item.deactivate_at := v_now + interval '5 days';
      update public.zynth_member_deactivation_schedule
      set status='notice',notice_sent_at=v_now,deactivate_at=v_item.deactivate_at,updated_at=v_now
      where user_id=v_item.user_id and status='pending';
      insert into public.notifications(user_id,title,body,type,metadata)
      values(v_item.user_id,'Account deactivation scheduled',
        'Your ZYNTH account has not qualified as an investor. It is scheduled for deactivation in five days. Complete your investment or contact support before the scheduled date.',
        'account',jsonb_build_object('event','member_deactivation_notice','deactivate_at',v_item.deactivate_at));
      insert into public.notifications(user_id,title,body,type,metadata)
      select unnest(v_recipients),'Referred member deactivation notice',
        'A member in your referral network has received a five-day notice because they have not qualified as an investor. Their referral attribution and history remain preserved.',
        'account',jsonb_build_object('event','referred_member_deactivation_notice','member_id',v_item.user_id,'deactivate_at',v_item.deactivate_at);
      insert into public.audit_logs(action,target_type,target_id,metadata)
      values('member_auto_deactivation_notice','user',v_item.user_id,jsonb_build_object('notice_at',v_now,'deactivate_at',v_item.deactivate_at,'source','scheduled_cron'));
      v_notices := v_notices + 1;
    elsif v_item.status='notice' then
      update public.users set account_status='deactivated',updated_at=v_now
      where id=v_item.user_id and account_status='active';
      if found then
        update public.zynth_member_deactivation_schedule
        set status='deactivated',deactivated_at=v_now,updated_at=v_now
        where user_id=v_item.user_id and status='notice';
        insert into public.notifications(user_id,title,body,type,metadata)
        values(v_item.user_id,'Your ZYNTH account has been deactivated',
          'Your account has been deactivated because it did not qualify as an investor within the conversion period. Your account history and referral attribution have not been deleted. Contact support if you believe this was a mistake.',
          'account',jsonb_build_object('event','member_auto_deactivated'));
        insert into public.notifications(user_id,title,body,type,metadata)
        select unnest(v_recipients),'Referred member deactivated',
          'A member in your referral network has been deactivated after the five-day notice period. Referral attribution and history remain preserved.',
          'account',jsonb_build_object('event','referred_member_deactivated','member_id',v_item.user_id);
        insert into public.audit_logs(action,target_type,target_id,metadata)
        values('member_auto_deactivated','user',v_item.user_id,jsonb_build_object('deactivated_at',v_now,'source','scheduled_cron'));
        v_deactivated := v_deactivated + 1;
      else
        update public.zynth_member_deactivation_schedule
        set status='skipped',skip_reason='account_status_changed',updated_at=v_now
        where user_id=v_item.user_id and status='notice';
        v_skipped := v_skipped + 1;
      end if;
    end if;
  end loop;
  return jsonb_build_object('ok',true,'checked',v_checked,'notices',v_notices,'deactivated',v_deactivated,'skipped',v_skipped);
end;
$$;

revoke all on function public.zynth_process_member_deactivation(text) from public;
grant execute on function public.zynth_process_member_deactivation(text) to anon, authenticated;
