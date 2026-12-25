-- Secure payout account management: PIN-gated add/update/remove, with historical payout references preserved.
alter table public.withdrawal_beneficiaries
  add column if not exists is_active boolean not null default true;

alter table public.zynth_withdrawal_security_events
  drop constraint if exists zynth_withdrawal_security_events_event_type_check;
alter table public.zynth_withdrawal_security_events
  add constraint zynth_withdrawal_security_events_event_type_check
  check (event_type = any (array[
    'pin_set','pin_changed','pin_success','pin_failure','pin_locked',
    'withdrawal_blocked_pin','withdrawal_submitted','beneficiary_added',
    'beneficiary_updated','beneficiary_deleted'
  ]::text[]));

create or replace function public.zynth_manage_withdrawal_beneficiary(
 p_action text,p_pin text,p_beneficiary_id uuid default null,
 p_bank_name text default null,p_account_number text default null,p_account_name text default null
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 uid uuid:=auth.uid(); b public.withdrawal_beneficiaries%rowtype; new_id uuid;
 pin_ok boolean; locked_until timestamptz; active_request boolean; next_default uuid;
begin
 if uid is null then raise exception 'AUTHENTICATION_REQUIRED'; end if;
 if p_action not in ('add','update','remove') then raise exception 'INVALID_BENEFICIARY_ACTION'; end if;
 pin_ok:=public.zynth_withdrawal_pin_check(p_pin);
 if not pin_ok then
  select zp.locked_until into locked_until from public.zynth_withdrawal_pins zp where zp.user_id=uid;
  if locked_until is not null and locked_until>pg_catalog.now() then return pg_catalog.jsonb_build_object('ok',false,'code','PIN_LOCKED'); end if;
  return pg_catalog.jsonb_build_object('ok',false,'code','INVALID_PIN');
 end if;
 if p_action='add' then
  if coalesce(pg_catalog.btrim(p_bank_name),'')='' or p_account_number !~ '^[0-9]{10}$' or coalesce(pg_catalog.btrim(p_account_name),'')='' then raise exception 'INVALID_BENEFICIARY'; end if;
  select wb.id into new_id from public.withdrawal_beneficiaries wb where wb.user_id=uid and wb.account_number=p_account_number and not wb.is_active for update;
  if new_id is not null then
   update public.withdrawal_beneficiaries set bank_name=pg_catalog.btrim(p_bank_name),account_name=pg_catalog.btrim(p_account_name),is_active=true,is_verified=false,
    is_default=not exists(select 1 from public.withdrawal_beneficiaries x where x.user_id=uid and x.is_active),
    security_locked_until=pg_catalog.now()+interval '24 hours',last_changed_at=pg_catalog.now(),updated_at=pg_catalog.now()
   where id=new_id and user_id=uid;
  else
   insert into public.withdrawal_beneficiaries(user_id,bank_name,account_number,account_name,is_verified,is_default,security_locked_until,last_changed_at,is_active)
   values(uid,pg_catalog.btrim(p_bank_name),p_account_number,pg_catalog.btrim(p_account_name),false,
    not exists(select 1 from public.withdrawal_beneficiaries x where x.user_id=uid and x.is_active),
    pg_catalog.now()+interval '24 hours',pg_catalog.now(),true) returning id into new_id;
  end if;
  insert into public.zynth_withdrawal_security_events(user_id,event_type,beneficiary_id,metadata)
  values(uid,'beneficiary_added',new_id,pg_catalog.jsonb_build_object('cooling_hours',24));
  return pg_catalog.jsonb_build_object('ok',true,'beneficiary_id',new_id,'security_locked_until',pg_catalog.now()+interval '24 hours');
 end if;
 if p_beneficiary_id is null then raise exception 'BENEFICIARY_REQUIRED'; end if;
 select * into b from public.withdrawal_beneficiaries wb where wb.id=p_beneficiary_id and wb.user_id=uid and wb.is_active for update;
 if not found then raise exception 'BENEFICIARY_NOT_FOUND'; end if;
 select exists(select 1 from public.withdrawal_requests wr where wr.user_id=uid and wr.beneficiary_id=b.id and wr.status not in ('paid','rejected','cancelled','failed')) into active_request;
 if active_request then return pg_catalog.jsonb_build_object('ok',false,'code','BENEFICIARY_HAS_PENDING_WITHDRAWAL'); end if;
 if p_action='update' then
  if coalesce(pg_catalog.btrim(p_bank_name),'')='' or p_account_number !~ '^[0-9]{10}$' or coalesce(pg_catalog.btrim(p_account_name),'')='' then raise exception 'INVALID_BENEFICIARY'; end if;
  update public.withdrawal_beneficiaries set bank_name=pg_catalog.btrim(p_bank_name),account_number=p_account_number,account_name=pg_catalog.btrim(p_account_name),
   is_verified=false,security_locked_until=pg_catalog.now()+interval '24 hours',last_changed_at=pg_catalog.now(),updated_at=pg_catalog.now()
  where id=b.id and user_id=uid;
  insert into public.zynth_withdrawal_security_events(user_id,event_type,beneficiary_id,metadata)
  values(uid,'beneficiary_updated',b.id,pg_catalog.jsonb_build_object('cooling_hours',24));
  return pg_catalog.jsonb_build_object('ok',true,'beneficiary_id',b.id,'security_locked_until',pg_catalog.now()+interval '24 hours');
 end if;
 update public.withdrawal_beneficiaries set is_active=false,is_default=false,updated_at=pg_catalog.now() where id=b.id and user_id=uid;
 if b.is_default then
  select wb.id into next_default from public.withdrawal_beneficiaries wb where wb.user_id=uid and wb.is_active order by wb.created_at desc limit 1;
  if next_default is not null then update public.withdrawal_beneficiaries set is_default=true,updated_at=pg_catalog.now() where id=next_default and user_id=uid; end if;
 end if;
 insert into public.zynth_withdrawal_security_events(user_id,event_type,beneficiary_id,metadata)
 values(uid,'beneficiary_deleted',b.id,pg_catalog.jsonb_build_object('soft_deleted',true));
 return pg_catalog.jsonb_build_object('ok',true,'beneficiary_id',b.id,'deleted',true);
exception when unique_violation then raise exception 'BENEFICIARY_ALREADY_EXISTS';
end;
$function$;

revoke all on function public.zynth_manage_withdrawal_beneficiary(text,text,uuid,text,text,text) from public, anon;
grant execute on function public.zynth_manage_withdrawal_beneficiary(text,text,uuid,text,text,text) to authenticated;
revoke all on function public.zynth_add_withdrawal_beneficiary(text,text,text) from public, anon, authenticated;

-- Removed payout accounts cannot be used for newly submitted withdrawals.
create or replace function public.request_withdrawal_by_source(
 p_user_id uuid,p_amount numeric,p_beneficiary_id uuid,p_source text,p_pin text
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_risk public.zynth_risk_scores%rowtype; v_result jsonb; v_intent jsonb; v_locked timestamptz;
begin
 if auth.uid() is null or auth.uid()<>p_user_id then raise exception 'AUTHORIZATION_REQUIRED'; end if;
 if not public.zynth_kyc_is_complete(p_user_id) then raise exception 'KYC_REQUIRED'; end if;
 if not public.zynth_withdrawal_pin_check(p_pin) then
  select zp.locked_until into v_locked from public.zynth_withdrawal_pins zp where zp.user_id=p_user_id;
  return jsonb_build_object('ok',false,'code',case when v_locked is not null and v_locked>now() then 'PIN_LOCKED' else 'INVALID_PIN' end);
 end if;
 if not exists(select 1 from public.withdrawal_beneficiaries where id=p_beneficiary_id and user_id=p_user_id and is_active=true) then raise exception 'BENEFICIARY_NOT_FOUND'; end if;
 if exists(select 1 from public.withdrawal_beneficiaries where id=p_beneficiary_id and user_id=p_user_id and security_locked_until is not null and security_locked_until>now()) then raise exception 'BENEFICIARY_COOLING_DOWN'; end if;
 v_intent:=public.zynth_risk_record_system_event(p_user_id,'WITHDRAWAL_INTENT','withdrawal_security','beneficiary',p_beneficiary_id::text,NULL,NULL,NULL,jsonb_build_object('amount',p_amount,'source',p_source));
 select * into v_risk from public.zynth_risk_scores where user_id=p_user_id;
 if coalesce(v_risk.classification,'LOW')='CRITICAL' then
  insert into public.zynth_withdrawal_security_events(user_id,event_type,risk_score,metadata) values(p_user_id,'withdrawal_blocked_pin',coalesce(v_risk.score,0),jsonb_build_object('reason','CRITICAL_RISK_RESTRICTION'));
  raise exception 'WITHDRAWAL_RISK_REVIEW_REQUIRED';
 end if;
 v_result:=public.request_withdrawal_by_source(p_user_id,p_amount,p_beneficiary_id,p_source);
 if coalesce(v_risk.classification,'LOW')='HIGH' and coalesce((v_result->>'withdrawal_id'),'')<>'' then
  update public.withdrawal_requests set status='under_review',metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('risk_review_required',true,'risk_score',v_risk.score,'risk_classification',v_risk.classification) where id=(v_result->>'withdrawal_id')::uuid;
  v_result:=v_result||jsonb_build_object('status','under_review','risk_review_required',true);
 end if;
 return v_result;
end;
$function$;

-- Beneficiary details are read-only through the Data API. All mutations must pass through the PIN-verifying RPC.
drop policy if exists users_manage_own_withdrawal_beneficiaries on public.withdrawal_beneficiaries;
drop policy if exists users_read_own_withdrawal_beneficiaries on public.withdrawal_beneficiaries;
create policy users_read_own_withdrawal_beneficiaries
on public.withdrawal_beneficiaries
for select to authenticated
using ((select auth.uid()) = user_id);
revoke insert, update, delete on public.withdrawal_beneficiaries from anon, authenticated;
grant select on public.withdrawal_beneficiaries to authenticated;
