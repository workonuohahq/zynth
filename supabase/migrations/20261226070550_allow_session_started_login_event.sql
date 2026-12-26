-- Keep the security-session registration event compatible with the login-event allowlist.
-- zynth_security_register_session_v2 emits this event after atomically replacing
-- the previous active device session. Without the allowlist entry, the whole
-- registration transaction rolls back and installed-app login cannot complete.

ALTER TABLE public.zynth_security_login_events
  DROP CONSTRAINT IF EXISTS zynth_security_login_events_event_type_check;

ALTER TABLE public.zynth_security_login_events
  ADD CONSTRAINT zynth_security_login_events_event_type_check
  CHECK (event_type = ANY (ARRAY[
    'login_success'::text,
    'login_failure'::text,
    'logout'::text,
    'session_revoked'::text,
    'all_sessions_revoked'::text,
    'new_device'::text,
    'password_change'::text,
    'email_change'::text,
    'reauth_required'::text,
    'suspicious_login'::text,
    'single_device_session_started'::text
  ]));
