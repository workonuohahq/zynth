-- BioCore consent ledger and fail-closed enrolment lifecycle.
-- Additive only. Apply to isolated PostgreSQL first; do not run against production
-- until migration history is reconciled and the reviewed release gates are met.

begin;

create table if not exists biocore.consent_notices (
  notice_version text primary key check (length(notice_version) between 1 and 100),
  purpose text not null check (purpose = 'face_verification'),
  notice_body text not null check (length(btrim(notice_body)) >= 100),
  notice_digest bytea not null check (octet_length(notice_digest) = 32),
  policy_version text not null check (length(policy_version) between 1 and 100),
  is_current boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  constraint biocore_notice_publication_state check (
    (is_current = false) or (published_at is not null)
  )
);

create unique index if not exists biocore_one_current_notice_per_purpose
  on biocore.consent_notices(purpose) where is_current;

create table if not exists biocore.consent_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in (
    'consent_granted','consent_declined','consent_withdrawn'
  )),
  purpose text not null check (purpose = 'face_verification'),
  notice_version text,
  notice_digest bytea check (notice_digest is null or octet_length(notice_digest) = 32),
  policy_version text not null check (length(policy_version) between 1 and 100),
  correlation_id uuid not null,
  idempotency_key uuid not null,
  recorded_at timestamptz not null default now(),
  constraint biocore_consent_event_notice_pair check (
    (notice_version is null and notice_digest is null)
    or (notice_version is not null and notice_digest is not null)
  )
);

create unique index if not exists biocore_consent_event_idempotency
  on biocore.consent_events(user_id, idempotency_key) where user_id is not null;
create index if not exists biocore_consent_events_user_time
  on biocore.consent_events(user_id, recorded_at desc) where user_id is not null;

create table if not exists biocore.consent_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state text not null check (state in ('consented','declined','withdrawn')),
  purpose text not null check (purpose = 'face_verification'),
  notice_version text,
  notice_digest bytea check (notice_digest is null or octet_length(notice_digest) = 32),
  policy_version text not null,
  latest_event_id uuid not null references biocore.consent_events(id),
  consented_at timestamptz,
  withdrawn_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint biocore_consent_state_notice_pair check (
    (notice_version is null and notice_digest is null)
    or (notice_version is not null and notice_digest is not null)
  ),
  constraint biocore_consent_state_timestamps check (
    (state = 'consented' and consented_at is not null and withdrawn_at is null)
    or (state = 'declined' and withdrawn_at is null)
    or (state = 'withdrawn' and withdrawn_at is not null)
  )
);

create index if not exists biocore_consent_state_status_updated
  on biocore.consent_state(state, updated_at desc);

create table if not exists biocore.request_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('consent_read','consent_write','consent_withdraw')),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count between 1 and 1000),
  primary key (user_id, action)
);

alter table biocore.consent_notices enable row level security;
alter table biocore.consent_events enable row level security;
alter table biocore.consent_state enable row level security;
alter table biocore.request_limits enable row level security;

revoke all on biocore.consent_notices, biocore.consent_events, biocore.consent_state, biocore.request_limits
  from public, anon, authenticated, service_role;
revoke all on schema biocore from public, anon, authenticated, service_role;

-- Consent events and published notices are immutable. The sole permitted event
-- update is FK-driven anonymisation of user_id when an Auth account is deleted.
create or replace function biocore.reject_consent_ledger_mutation()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $$
begin
  if tg_op = 'UPDATE'
     and old.user_id is not null
     and new.user_id is null
     and (to_jsonb(new) - 'user_id') = (to_jsonb(old) - 'user_id') then
    return new;
  end if;
  raise exception 'BIOCORE_APPEND_ONLY_LEDGER';
end;
$$;

drop trigger if exists biocore_consent_events_append_only on biocore.consent_events;
create trigger biocore_consent_events_append_only
before update or delete on biocore.consent_events
for each row execute function biocore.reject_consent_ledger_mutation();

create or replace function biocore.reject_notice_mutation()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $$
begin
  if tg_op = 'UPDATE'
     and old.is_current = true
     and new.is_current = false
     and (to_jsonb(new) - 'is_current') = (to_jsonb(old) - 'is_current') then
    return new;
  end if;
  raise exception 'BIOCORE_NOTICE_IMMUTABLE';
end;
$$;

drop trigger if exists biocore_consent_notices_immutable on biocore.consent_notices;
create trigger biocore_consent_notices_immutable
before update or delete on biocore.consent_notices
for each row execute function biocore.reject_notice_mutation();

-- Internal transaction helper: immediately disables the user's biometric path,
-- clears ciphertext metadata, revokes challenges, and writes non-payload audit
-- events. No external KMS key deletion is implied by this database operation.
create or replace function biocore.revoke_user_enrollment_data(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, biocore
as $$
declare
  v_had_template boolean;
  v_changed integer;
begin
  select exists (
    select 1 from biocore.enrollments
    where user_id = p_user_id
      and encrypted_template is not null
  ) into v_had_template;

  update biocore.enrollments
     set status = 'revoked',
         revoked_at = coalesce(revoked_at, now()),
         encrypted_template = null,
         encryption_key_version = null,
         model_id = null,
         model_version = null,
         template_format_version = null,
         updated_at = now()
   where user_id = p_user_id
     and (status in ('pending','active') or encrypted_template is not null);
  get diagnostics v_changed = row_count;

  update biocore.challenges
     set state = 'expired'
   where user_id = p_user_id and state = 'pending';

  if v_changed > 0 then
    insert into biocore.security_events(user_id, correlation_id, event_type, outcome)
    values (p_user_id, gen_random_uuid(), 'enrollment_revoked', 'allowed');
  end if;

  if v_had_template then
    insert into biocore.security_events(user_id, correlation_id, event_type, outcome)
    values (p_user_id, gen_random_uuid(), 'template_deleted', 'allowed');
  end if;
end;
$$;

revoke all on function biocore.revoke_user_enrollment_data(uuid) from public, anon, authenticated, service_role;
revoke all on function biocore.reject_consent_ledger_mutation() from public, anon, authenticated, service_role;
revoke all on function biocore.reject_notice_mutation() from public, anon, authenticated, service_role;

-- Returns only the currently published notice. No notice is seeded by this
-- migration: publication requires privacy/legal approval of the actual wording.
create or replace function public.zynth_biocore_current_notice()
returns jsonb
language sql
security definer
set search_path = pg_catalog, biocore
as $$
  select jsonb_build_object(
    'noticeVersion', n.notice_version,
    'purpose', n.purpose,
    'noticeBody', n.notice_body,
    'noticeDigest', encode(n.notice_digest, 'hex'),
    'policyVersion', n.policy_version,
    'publishedAt', n.published_at
  )
  from biocore.consent_notices n
  where n.is_current = true
  limit 1;
$$;

-- Consent decisions are recorded only against the exact currently published
-- notice. Identity and timestamps are supplied by the trusted server boundary.
create or replace function public.zynth_biocore_record_consent(
  p_user_id uuid,
  p_notice_version text,
  p_decision text,
  p_policy_version text,
  p_correlation_id uuid,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, biocore
as $$
declare
  v_notice biocore.consent_notices%rowtype;
  v_existing biocore.consent_events%rowtype;
  v_event_id uuid;
  v_state text;
  v_now timestamptz := now();
begin
  if p_user_id is null or p_correlation_id is null or p_idempotency_key is null then
    raise exception 'BIOCORE_INVALID_REQUEST';
  end if;
  if p_decision is null or p_decision not in ('granted','declined') then
    raise exception 'BIOCORE_INVALID_DECISION';
  end if;
  if p_policy_version is null or length(p_policy_version) not between 1 and 100 then
    raise exception 'BIOCORE_INVALID_POLICY_VERSION';
  end if;

  select * into v_notice
    from biocore.consent_notices
   where notice_version = p_notice_version
     and is_current = true
   for share;
  if not found then raise exception 'BIOCORE_NOTICE_STALE_OR_UNPUBLISHED'; end if;
  if v_notice.policy_version <> p_policy_version then
    raise exception 'BIOCORE_POLICY_VERSION_MISMATCH';
  end if;

  perform 1 from auth.users where id = p_user_id;
  if not found then raise exception 'BIOCORE_ACCOUNT_NOT_FOUND'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  perform 1 from biocore.consent_state where user_id = p_user_id for update;

  select * into v_existing
    from biocore.consent_events
   where user_id = p_user_id and idempotency_key = p_idempotency_key;
  if found then
    if (p_decision = 'granted' and v_existing.event_type <> 'consent_granted')
       or (p_decision = 'declined' and v_existing.event_type <> 'consent_declined')
       or v_existing.notice_version <> v_notice.notice_version
       or v_existing.notice_digest <> v_notice.notice_digest
       or v_existing.policy_version <> p_policy_version then
      raise exception 'BIOCORE_IDEMPOTENCY_CONFLICT';
    end if;
    return jsonb_build_object(
      'state', case when v_existing.event_type = 'consent_granted' then 'consented' else 'declined' end,
      'eventId', v_existing.id,
      'updatedAt', v_existing.recorded_at
    );
  end if;

  insert into biocore.consent_events(
    user_id,event_type,purpose,notice_version,notice_digest,policy_version,
    correlation_id,idempotency_key
  ) values (
    p_user_id,
    case when p_decision = 'granted' then 'consent_granted' else 'consent_declined' end,
    'face_verification',v_notice.notice_version,v_notice.notice_digest,
    p_policy_version,p_correlation_id,p_idempotency_key
  ) returning id into v_event_id;

  v_state := case when p_decision = 'granted' then 'consented' else 'declined' end;

  insert into biocore.consent_state(
    user_id,state,purpose,notice_version,notice_digest,policy_version,
    latest_event_id,consented_at,withdrawn_at,updated_at
  ) values (
    p_user_id,v_state,'face_verification',v_notice.notice_version,
    v_notice.notice_digest,p_policy_version,v_event_id,
    case when v_state = 'consented' then v_now else null end,null,v_now
  )
  on conflict (user_id) do update set
    state = excluded.state,
    purpose = excluded.purpose,
    notice_version = excluded.notice_version,
    notice_digest = excluded.notice_digest,
    policy_version = excluded.policy_version,
    latest_event_id = excluded.latest_event_id,
    consented_at = excluded.consented_at,
    withdrawn_at = null,
    updated_at = excluded.updated_at;

  if v_state = 'declined' then
    perform biocore.revoke_user_enrollment_data(p_user_id);
  end if;

  return jsonb_build_object('state',v_state,'eventId',v_event_id,'updatedAt',v_now);
end;
$$;

create or replace function public.zynth_biocore_get_consent_state(p_user_id uuid)
returns jsonb
language sql
security definer
set search_path = pg_catalog, biocore
as $$
  select jsonb_build_object(
    'state', coalesce(s.state, 'not_consented'),
    'purpose', 'face_verification',
    'noticeVersion', s.notice_version,
    'policyVersion', s.policy_version,
    'consentedAt', s.consented_at,
    'withdrawnAt', s.withdrawn_at,
    'updatedAt', s.updated_at
  )
  from (select 1) seed
  left join biocore.consent_state s on s.user_id = p_user_id;
$$;

create or replace function public.zynth_biocore_begin_enrollment(
  p_user_id uuid,
  p_correlation_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, biocore
as $$
declare
  v_state biocore.consent_state%rowtype;
  v_enrollment_id uuid;
begin
  if p_user_id is null or p_correlation_id is null then
    raise exception 'BIOCORE_INVALID_REQUEST';
  end if;

  select * into v_state
    from biocore.consent_state
   where user_id = p_user_id
   for update;
  if not found or v_state.state <> 'consented' then
    raise exception 'BIOCORE_CONSENT_REQUIRED';
  end if;

  if not exists (
    select 1 from biocore.consent_notices
    where notice_version = v_state.notice_version
      and notice_digest = v_state.notice_digest
      and policy_version = v_state.policy_version
      and is_current = true
  ) then
    raise exception 'BIOCORE_CONSENT_EXPIRED';
  end if;

  if exists (select 1 from biocore.enrollments where user_id=p_user_id and status='active') then
    raise exception 'BIOCORE_ENROLLMENT_ALREADY_ACTIVE';
  end if;

  select id into v_enrollment_id
    from biocore.enrollments
   where user_id=p_user_id and status='pending'
   order by created_at desc limit 1;
  if v_enrollment_id is not null then return v_enrollment_id; end if;

  insert into biocore.enrollments(
    user_id,status,consent_notice_version,consented_at
  ) values (
    p_user_id,'pending',v_state.notice_version,v_state.consented_at
  ) returning id into v_enrollment_id;

  insert into biocore.security_events(user_id,correlation_id,event_type,outcome)
  values (p_user_id,p_correlation_id,'enrollment_started','allowed');

  return v_enrollment_id;
end;
$$;

create or replace function public.zynth_biocore_withdraw_consent(
  p_user_id uuid,
  p_policy_version text,
  p_correlation_id uuid,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, biocore
as $$
declare
  v_state biocore.consent_state%rowtype;
  v_existing biocore.consent_events%rowtype;
  v_event_id uuid;
  v_now timestamptz := now();
begin
  if p_user_id is null or p_correlation_id is null or p_idempotency_key is null
     or p_policy_version is null or length(p_policy_version) not between 1 and 100 then
    raise exception 'BIOCORE_INVALID_REQUEST';
  end if;

  perform 1 from auth.users where id=p_user_id;
  if not found then raise exception 'BIOCORE_ACCOUNT_NOT_FOUND'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  select * into v_state from biocore.consent_state where user_id=p_user_id for update;

  select * into v_existing from biocore.consent_events
   where user_id=p_user_id and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.event_type <> 'consent_withdrawn' then
      raise exception 'BIOCORE_IDEMPOTENCY_CONFLICT';
    end if;
    if v_existing.policy_version <> p_policy_version then
      raise exception 'BIOCORE_IDEMPOTENCY_CONFLICT';
    end if;
    return jsonb_build_object(
      'state', coalesce(v_state.state,'not_consented'),
      'eventId', v_existing.id,
      'updatedAt', coalesce(v_state.updated_at,v_existing.recorded_at)
    );
  end if;

  insert into biocore.consent_events(
    user_id,event_type,purpose,notice_version,notice_digest,policy_version,
    correlation_id,idempotency_key
  ) values (
    p_user_id,'consent_withdrawn','face_verification',v_state.notice_version,
    v_state.notice_digest,p_policy_version,p_correlation_id,p_idempotency_key
  ) returning id into v_event_id;

  insert into biocore.consent_state(
    user_id,state,purpose,notice_version,notice_digest,policy_version,
    latest_event_id,consented_at,withdrawn_at,updated_at
  ) values (
    p_user_id,'withdrawn','face_verification',v_state.notice_version,
    v_state.notice_digest,p_policy_version,v_event_id,null,v_now,v_now
  )
  on conflict (user_id) do update set
    state='withdrawn',
    policy_version=excluded.policy_version,
    latest_event_id=excluded.latest_event_id,
    consented_at=null,
    withdrawn_at=excluded.withdrawn_at,
    updated_at=excluded.updated_at;

  perform biocore.revoke_user_enrollment_data(p_user_id);

  return jsonb_build_object('state','withdrawn','eventId',v_event_id,'updatedAt',v_now);
end;
$$;


create or replace function public.zynth_biocore_consume_rate_limit(
  p_user_id uuid,
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, biocore
as $$
declare
  v_count integer;
  v_now timestamptz := now();
begin
  if p_user_id is null
     or p_limit is null
     or p_window_seconds is null
     or p_action is null
     or p_action not in ('consent_read','consent_write','consent_withdraw')
     or p_limit not between 1 and 60
     or p_window_seconds not between 1 and 3600 then
    raise exception 'BIOCORE_INVALID_RATE_LIMIT_REQUEST';
  end if;

  insert into biocore.request_limits(user_id,action,window_started_at,request_count)
  values (p_user_id,p_action,v_now,1)
  on conflict (user_id,action) do update set
    window_started_at = case
      when biocore.request_limits.window_started_at + make_interval(secs => p_window_seconds) <= v_now
      then v_now else biocore.request_limits.window_started_at end,
    request_count = case
      when biocore.request_limits.window_started_at + make_interval(secs => p_window_seconds) <= v_now
      then 1 else biocore.request_limits.request_count + 1 end
  returning request_count into v_count;

  return v_count <= p_limit;
end;
$$;

revoke all on function public.zynth_biocore_current_notice() from public, anon, authenticated;
revoke all on function public.zynth_biocore_record_consent(uuid,text,text,text,uuid,uuid) from public, anon, authenticated;
revoke all on function public.zynth_biocore_get_consent_state(uuid) from public, anon, authenticated;
revoke all on function public.zynth_biocore_begin_enrollment(uuid,uuid) from public, anon, authenticated;
revoke all on function public.zynth_biocore_withdraw_consent(uuid,text,uuid,uuid) from public, anon, authenticated;
revoke all on function public.zynth_biocore_consume_rate_limit(uuid,text,integer,integer) from public, anon, authenticated;

grant execute on function public.zynth_biocore_current_notice() to service_role;
grant execute on function public.zynth_biocore_record_consent(uuid,text,text,text,uuid,uuid) to service_role;
grant execute on function public.zynth_biocore_get_consent_state(uuid) to service_role;
grant execute on function public.zynth_biocore_begin_enrollment(uuid,uuid) to service_role;
grant execute on function public.zynth_biocore_withdraw_consent(uuid,text,uuid,uuid) to service_role;
grant execute on function public.zynth_biocore_consume_rate_limit(uuid,text,integer,integer) to service_role;

commit;
