-- Runs only against the disposable PostgreSQL service in GitHub Actions.
-- The bootstrap creates Supabase-like roles/auth.users before migrations run.

\set ON_ERROR_STOP on

insert into auth.users(id) values
 ('11111111-1111-4111-8111-111111111111'),
 ('22222222-2222-4222-8222-222222222222');

insert into biocore.consent_notices(
  notice_version,purpose,notice_body,notice_digest,policy_version,is_current,published_at
) values (
  'test-face-v1',
  'face_verification',
  'SYNTHETIC TEST NOTICE ONLY. This fixture is not approved for production use. It exists only to validate database state transitions, version binding, and access controls in an isolated test database.',
  decode(repeat('ab',32),'hex'),
  'test-policy-v1',
  true,
  now()
);

do $$
begin
  begin
    update biocore.consent_notices set notice_body='tampered notice text' where notice_version='test-face-v1';
    raise exception 'notice immutability unexpectedly allowed update';
  exception when others then
    if sqlerrm = 'notice immutability unexpectedly allowed update' then raise; end if;
    if sqlerrm <> 'BIOCORE_NOTICE_IMMUTABLE' then raise; end if;
  end;
end;
$$;

-- Only the trusted server role can call the exposed RPC wrappers.
set role service_role;
select public.zynth_biocore_current_notice();
select public.zynth_biocore_get_consent_state('11111111-1111-4111-8111-111111111111');
select public.zynth_biocore_record_consent(
  '11111111-1111-4111-8111-111111111111',
  'test-face-v1','granted','test-policy-v1',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
);
-- Same idempotency key and payload returns the same ledger event.
select public.zynth_biocore_record_consent(
  '11111111-1111-4111-8111-111111111111',
  'test-face-v1','granted','test-policy-v1',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
);
select public.zynth_biocore_begin_enrollment(
  '11111111-1111-4111-8111-111111111111',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
);
-- Repeating begin returns the same pending enrolment rather than duplicating it.
select public.zynth_biocore_begin_enrollment(
  '11111111-1111-4111-8111-111111111111',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
);
reset role;

-- Simulate a template written by a future, reviewed encryption adapter. This is
-- synthetic ciphertext only; the production activation path remains disabled.
update biocore.enrollments
   set status='active',
       encrypted_template=decode(repeat('cd',32),'hex'),
       encryption_key_version='synthetic-kms-v0',
       model_id='synthetic-test-model',
       model_version='0.0-test',
       template_format_version='test-v1'
 where user_id='11111111-1111-4111-8111-111111111111'
   and status='pending';

insert into biocore.challenges(
  user_id,purpose,nonce_hash,state,expires_at
) values (
  '11111111-1111-4111-8111-111111111111',
  'enrollment',decode(repeat('ef',32),'hex'),'pending',now()+interval '5 minutes'
);

set role service_role;
select public.zynth_biocore_withdraw_consent(
  '11111111-1111-4111-8111-111111111111',
  'test-policy-v1',
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
);
-- Withdrawal retries with the same idempotency key must not append a new event.
select public.zynth_biocore_withdraw_consent(
  '11111111-1111-4111-8111-111111111111',
  'test-policy-v1',
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
);
reset role;

do $$
declare
  v_count integer;
  v_state text;
  v_status text;
  v_ciphertext bytea;
  v_challenge_state text;
  v_event_id uuid;
begin
  select state into v_state from biocore.consent_state
   where user_id='11111111-1111-4111-8111-111111111111';
  if v_state <> 'withdrawn' then raise exception 'withdrawal did not block consent state'; end if;

  select status,encrypted_template into v_status,v_ciphertext
    from biocore.enrollments where user_id='11111111-1111-4111-8111-111111111111';
  if v_status <> 'revoked' or v_ciphertext is not null then
    raise exception 'withdrawal did not revoke enrolment and clear ciphertext';
  end if;

  select state into v_challenge_state from biocore.challenges
   where user_id='11111111-1111-4111-8111-111111111111';
  if v_challenge_state <> 'expired' then raise exception 'withdrawal did not expire challenge'; end if;

  select count(*) into v_count from biocore.consent_events
   where user_id='11111111-1111-4111-8111-111111111111';
  if v_count <> 2 then raise exception 'expected grant and withdrawal events, got %',v_count; end if;

  select count(*) into v_count from biocore.security_events
   where user_id='11111111-1111-4111-8111-111111111111'
     and event_type='enrollment_revoked';
  if v_count <> 1 then raise exception 'expected one enrolment revocation audit event, got %',v_count; end if;

  select id into v_event_id from biocore.consent_events
   where user_id='11111111-1111-4111-8111-111111111111'
   order by recorded_at limit 1;
  begin
    update biocore.consent_events set policy_version='tampered'
     where id=v_event_id;
    raise exception 'append-only ledger unexpectedly allowed update';
  exception when others then
    if sqlerrm = 'append-only ledger unexpectedly allowed update' then raise; end if;
    if sqlerrm <> 'BIOCORE_APPEND_ONLY_LEDGER' then raise; end if;
  end;

  if has_table_privilege('service_role','biocore.consent_events','SELECT')
     or has_table_privilege('service_role','biocore.request_limits','SELECT') then
    raise exception 'service_role unexpectedly has direct private table access';
  end if;
  if has_function_privilege('anon','public.zynth_biocore_record_consent(uuid,text,text,text,uuid,uuid)','EXECUTE') then
    raise exception 'anon unexpectedly can execute consent RPC';
  end if;
  if not has_function_privilege('service_role','public.zynth_biocore_record_consent(uuid,text,text,text,uuid,uuid)','EXECUTE') then
    raise exception 'service_role cannot execute consent RPC';
  end if;
  if not (select relrowsecurity from pg_class where oid='biocore.consent_events'::regclass) then
    raise exception 'RLS is not enabled on consent ledger';
  end if;
end;
$$;

-- A decline must revoke any existing template and expire pending challenges.
insert into biocore.enrollments(
  user_id,status,consent_notice_version,consented_at,encrypted_template,
  encryption_key_version,model_id,model_version,template_format_version
) values (
  '22222222-2222-4222-8222-222222222222','active','test-face-v1',now(),
  decode(repeat('12',32),'hex'),'synthetic-kms-v0','synthetic-test-model','0.0-test','test-v1'
);
insert into biocore.challenges(user_id,purpose,nonce_hash,state,expires_at)
values (
  '22222222-2222-4222-8222-222222222222','login',
  decode(repeat('34',32),'hex'),'pending',now()+interval '5 minutes'
);

-- A declined decision is persisted and must not create an enrolment.
set role service_role;
select public.zynth_biocore_record_consent(
  '22222222-2222-4222-8222-222222222222',
  'test-face-v1','declined','test-policy-v1',
  'ffffffff-ffff-4fff-8fff-ffffffffffff',
  '99999999-9999-4999-8999-999999999999'
);
do $$
begin
  begin
    perform public.zynth_biocore_begin_enrollment(
      '22222222-2222-4222-8222-222222222222',
      '88888888-8888-4888-8888-888888888888'
    );
    raise exception 'declined user unexpectedly started enrolment';
  exception when others then
    if sqlerrm = 'declined user unexpectedly started enrolment' then raise; end if;
    if sqlerrm <> 'BIOCORE_CONSENT_REQUIRED' then raise; end if;
  end;
end;
$$;
reset role;

do $$
declare
  v_status text;
  v_ciphertext bytea;
  v_challenge_state text;
begin
  select status,encrypted_template into v_status,v_ciphertext
    from biocore.enrollments
   where user_id='22222222-2222-4222-8222-222222222222';
  if v_status <> 'revoked' or v_ciphertext is not null then
    raise exception 'decline did not revoke existing template';
  end if;
  select state into v_challenge_state from biocore.challenges
   where user_id='22222222-2222-4222-8222-222222222222';
  if v_challenge_state <> 'expired' then raise exception 'decline did not expire challenge'; end if;
end;
$$;

-- The per-user fixed-window limiter is atomic and enforced server-side.
set role service_role;
do $$
declare
  v_allowed boolean;
begin
  v_allowed := public.zynth_biocore_consume_rate_limit(
    '22222222-2222-4222-8222-222222222222','consent_read',1,60
  );
  if not v_allowed then raise exception 'first request was unexpectedly rate limited'; end if;
  v_allowed := public.zynth_biocore_consume_rate_limit(
    '22222222-2222-4222-8222-222222222222','consent_read',1,60
  );
  if v_allowed then raise exception 'second request bypassed rate limit'; end if;
end;
$$;
reset role;

-- Account deletion anonymises immutable consent events, while deleting the
-- mutable state and account-linked enrolment/challenge rows.
delete from auth.users where id='11111111-1111-4111-8111-111111111111';
do $$
begin
  if exists (select 1 from biocore.consent_state where user_id='11111111-1111-4111-8111-111111111111') then
    raise exception 'consent state survived account deletion';
  end if;
  if exists (select 1 from biocore.consent_events where user_id='11111111-1111-4111-8111-111111111111') then
    raise exception 'consent event retained a deleted account identifier';
  end if;
end;
$$;
