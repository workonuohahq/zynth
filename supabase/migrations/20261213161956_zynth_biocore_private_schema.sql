begin;

create schema if not exists biocore;
comment on schema biocore is 'Private ZYNTH biometric security data; not exposed through the Supabase Data API.';

revoke all on schema biocore from public, anon, authenticated, service_role;

create table if not exists biocore.enrollments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null check (status in ('pending','active','revoked','rejected')),
  consent_notice_version text not null,
  consented_at timestamptz not null,
  revoked_at timestamptz,
  model_id text,
  model_version text,
  template_format_version text,
  encrypted_template bytea,
  encryption_key_version text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint biocore_active_template_complete check (
    status <> 'active' or (
      encrypted_template is not null
      and octet_length(encrypted_template) between 29 and 8192
      and model_id is not null
      and model_version is not null
      and template_format_version is not null
      and encryption_key_version is not null
    )
  ),
  constraint biocore_non_active_template_absent check (
    status = 'active' or encrypted_template is null
  ),
  constraint biocore_revocation_timestamp check (
    (status = 'revoked' and revoked_at is not null)
    or (status <> 'revoked' and revoked_at is null)
  )
);

create unique index if not exists biocore_one_active_enrollment_per_user
  on biocore.enrollments(user_id) where status = 'active';
create unique index if not exists biocore_one_pending_enrollment_per_user
  on biocore.enrollments(user_id) where status = 'pending';
create index if not exists biocore_enrollments_user_created
  on biocore.enrollments(user_id, created_at desc);

create table if not exists biocore.challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  purpose text not null check (purpose in ('enrollment','login','device_risk','sensitive_action')),
  nonce_hash bytea not null unique check (octet_length(nonce_hash) = 32),
  action_context_hash bytea check (
    action_context_hash is null or octet_length(action_context_hash) = 32
  ),
  state text not null default 'pending' check (state in ('pending','consumed','expired','locked')),
  attempts smallint not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  constraint biocore_challenge_expiry check (expires_at > created_at),
  constraint biocore_challenge_consumption check (
    (state = 'consumed' and consumed_at is not null)
    or (state <> 'consumed' and consumed_at is null)
  ),
  constraint biocore_sensitive_action_binding check (
    (purpose = 'sensitive_action' and action_context_hash is not null)
    or (purpose <> 'sensitive_action' and action_context_hash is null)
  )
);

create index if not exists biocore_challenges_user_expiry
  on biocore.challenges(user_id, expires_at desc);
create index if not exists biocore_challenges_pending_expiry
  on biocore.challenges(expires_at) where state = 'pending';

create table if not exists biocore.security_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  correlation_id uuid not null,
  event_type text not null check (event_type in (
    'enrollment_started','enrollment_activated','enrollment_revoked',
    'challenge_created','challenge_consumed','verification_succeeded',
    'verification_denied','template_deleted','rate_limited',
    'configuration_unavailable'
  )),
  outcome text not null check (outcome in ('allowed','denied','error')),
  model_version text,
  created_at timestamptz not null default now()
);

create index if not exists biocore_security_events_user_created
  on biocore.security_events(user_id, created_at desc);
create index if not exists biocore_security_events_correlation
  on biocore.security_events(correlation_id);

alter table biocore.enrollments enable row level security;
alter table biocore.challenges enable row level security;
alter table biocore.security_events enable row level security;

revoke all on all tables in schema biocore from public, anon, authenticated, service_role;
revoke all on all sequences in schema biocore from public, anon, authenticated, service_role;

commit;
