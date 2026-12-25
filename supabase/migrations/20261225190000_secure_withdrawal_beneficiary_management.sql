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
