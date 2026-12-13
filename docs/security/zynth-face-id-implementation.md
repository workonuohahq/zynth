# ZYNTH Face ID — implementation record

Status: Phase 1 design and repository safety review  
Target branch: `main`  
Runtime status: disabled / not implemented  
Production database: unchanged

## Product decisions

- Custom face verification with active liveness and passive presentation-attack detection.
- Enrolment is optional.
- Face verification is required at login for users who have enrolled, and for selected sensitive actions.
- Users who have not enrolled continue using the existing authentication flow.
- Existing Supabase password authentication, PWA device credentials, sessions, withdrawal PIN, KYC, risk controls and financial authorisation remain in place.
- No biometric feature is allowed to approve or execute a financial transaction by itself.

## Non-negotiable safety rules

1. Never trust a browser-provided `faceVerified` flag.
2. Only a server-validated, signed provider result may satisfy a challenge.
3. Bind every step-up approval to one user, one action, and (for money movement) the exact amount, currency and beneficiary.
4. Challenges and approvals must expire, be single-use and be consumed atomically.
5. Do not store raw selfie video or face photographs by default.
6. Do not put face templates or provider secrets in ordinary user profile records.
7. Do not allow admins or support staff to view biometric samples or bypass user verification.
8. Preserve password/recovery login for camera failure, unsupported devices and provider outages.
9. Do not weaken or replace existing PWA device/session validation.
10. Never delete or rewrite financial, security, audit or migration history as part of a biometric cleanup.

## Existing ZYNTH integration points inspected

- `app/dashboard/security/page.tsx`: current Security Center, withdrawal PIN, devices, sessions and sign-in activity.
- `app/api/security/session/route.ts`: existing Supabase-authenticated PWA credential validation and device/session registration/revocation.
- `lib/pwa/server.ts`: SHA-256 PWA credential hashing and active-device validation.
- `lib/supabase/server.ts`: Supabase SSR session client.
- `lib/admin/auth.ts`: existing role-aware admin context.
- `app/api/security/withdrawal-pin/route.ts`: existing withdrawal PIN operations.
- `supabase/migrations/20260927123330_zynth_pwa_device_credentials.sql`: existing PWA credential foundation.

These components must be extended carefully; do not create a second independent device/session identity.

## Recommended authentication sequence

For an enrolled user:

1. User submits their existing password through the current Supabase authentication flow.
2. ZYNTH immediately places the authenticated session into a restricted pending-verification state.
3. The server issues a short-lived, unpredictable, single-use face challenge.
4. The user completes provider-controlled liveness capture.
5. The provider performs PAD and face comparison against the enrolled biometric reference.
6. The server validates the provider signature/result, challenge binding, expiry, replay state and registered-device requirements.
7. On success, ZYNTH marks the session as Face-ID verified and permits normal protected access.
8. On failure or timeout, protected access remains blocked; the user can retry within limits or use the secure recovery route.

The pending-verification gate must be enforced server-side on protected routes and APIs. Hiding dashboard links in the browser is not sufficient.

For a user who has not enrolled, the existing login behaviour remains unchanged.

## Sensitive-action sequence

1. The backend creates an action challenge after validating the user's current session and permissions.
2. The challenge is bound to the exact action and immutable transaction fingerprint.
3. The provider verifies liveness and face match.
4. The backend validates the signed result and risk decision.
5. A short-lived, single-use authorisation is created for that exact action.
6. The financial operation re-checks and consumes the authorisation inside its server-side transaction boundary.

Changing amount, currency, beneficiary or action invalidates the approval.

## Biometric data boundary

The application database should store only the minimum metadata needed to operate the feature:

- User-to-provider credential reference and status.
- Consent/notice version and grant/withdrawal timestamps.
- Challenge lifecycle metadata.
- Verification outcomes and non-sensitive reason codes.
- Device and security event references.

Face templates should live in the selected provider's protected biometric collection or a separately controlled biometric store. Raw video and capture frames must not be retained by default. Provider retention, deletion, residency and subprocessors must be confirmed before production use.

## Provider integration decision

Amazon Rekognition Face Liveness is the initial candidate because it supports liveness sessions and face comparison/collection workflows. It is not yet connected or approved for production.

Before implementation, confirm:
- Availability of Face Liveness in the selected AWS region.
- A minimal IAM role/policy scoped to the required Rekognition operations.
- The React capture SDK's credential-delivery model.
- Collection/template retention and deletion semantics.
- No S3 video output configuration unless separately approved.
- Provider PAD performance and demographic testing.
- Data-processing terms, residency and transfer implications.

Keep AWS credentials server-side. Never put AWS secret keys in browser code, public environment variables or GitHub. Prefer short-lived, narrowly scoped client credentials if required by the official SDK.

If this provider requires an operational setup that cannot be safely simplified, stop and compare a managed alternative rather than introducing a complicated or insecure credential arrangement.

## Database migration safety

The live Supabase migration history and repository migration filenames are not currently a verified one-to-one match. Do not run `supabase db push`, apply a new migration, or perform a migration-history repair until a formal reconciliation has been completed.

Any eventual schema change must be additive, use service-role-only access for challenge and biometric metadata, enable RLS, and expose only narrowly scoped server-validated operations. No biometric templates, raw captures or provider secrets should be stored in public tables.

## Feature flag and release policy

- Feature remains disabled until provider integration, backend verification and the server-side pending-session gate are complete.
- Enrolment is optional.
- Do not add a Vercel production secret or enable the feature until the provider is selected and its minimal configuration is verified.
- Roll out to internal test accounts first, then a small consenting cohort.
- Keep existing login and financial workflows available throughout rollout.

## Phase gates

### Phase 1 — discovery and safety
- [x] Confirm repository, default branch and current production deployment.
- [x] Inspect existing Security Center and PWA device/session code.
- [x] Confirm Face ID has no existing implementation.
- [x] Inspect live migration history without changing it.
- [ ] Complete a formal repository-to-production migration reconciliation.
- [ ] Confirm provider availability, pricing, SDK and privacy terms.

### Phase 2 — backend foundation
- [ ] Additive biometric metadata schema, after migration reconciliation.
- [ ] Server-side provider adapter and signed-result validation.
- [ ] Challenge expiry, replay prevention, rate limiting and audit events.
- [ ] Device binding and pending-verification session gate.

### Phase 3 — user experience
- [ ] Optional enrolment and consent.
- [ ] Guided camera/liveness capture.
- [ ] Enrolled-user login verification.
- [ ] Device revocation, re-enrolment and recovery screens.

### Phase 4 — sensitive actions
- [ ] Step-up verification for beneficiary and security changes.
- [ ] Transaction-bound withdrawal authorisation.
- [ ] Atomic single-use approval consumption.

### Phase 5 — assurance
- [ ] PAD/replay/spoof testing.
- [ ] RLS, API, session and account-recovery tests.
- [ ] Demographic performance review and DPIA.
- [ ] Regression tests for existing money and authentication workflows.

### Phase 6 — controlled rollout
- [ ] Internal test accounts.
- [ ] Small opt-in cohort.
- [ ] Monitoring and rollback rehearsal.
- [ ] Gradual enablement only after all release gates pass.

## Purge policy

A biometric purge may remove only expired, verified temporary challenge records and provider test artifacts that are confirmed to belong to this feature. Keep audit events according to the approved retention schedule. Never purge existing ZYNTH user records, transactions, settlements, investments, device/session history, KYC records or migration history.
