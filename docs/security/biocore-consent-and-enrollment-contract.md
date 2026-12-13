# BioCore consent and enrolment data contract

Status: design specification only; not an activation approval.
Scope: consent-first account settings, server-side enrolment lifecycle, withdrawal and deletion.
Production impact: none. This document does not change the database, accept biometric payloads, or enable biometric processing.

## Release boundary

The current release remains hard-disabled in `lib/biocore/policy.mjs`. The dashboard readiness page is informational only. The existing private `biocore` tables are empty, have RLS enabled, and expose no table grants to application roles. Keep that boundary until the prerequisites below are independently verified.

Do not implement a client-side camera flow or accept face images, embeddings, template bytes, model identifiers, liveness claims, or consent timestamps from the browser. The browser may submit only an explicit consent decision and the currently displayed notice version. The server must derive the authenticated user ID, server timestamp, notice hash, and all policy values.

## Consent notice requirements

Before enrolment can be offered, the product must publish a versioned notice that states, in plain language:

- the precise purpose(s) for which face data and a derived template would be used;
- whether processing is one-to-one verification, account recovery, risk checks, or any other distinct use (no bundled or implied secondary purposes);
- what is collected, what is derived, what is never retained (especially raw camera media), and the exact retention/deletion schedule;
- the legal basis and the user's ability to decline without losing ordinary account access or non-biometric verification;
- the processors, storage/processing regions, cross-border transfers, retention periods, and contact route for privacy requests;
- how to withdraw consent, how quickly processing stops, what is deleted, and any narrow records that must be retained for security/legal obligations;
- the risks, known accuracy limitations, accessibility limitations, and a non-biometric alternative.

Each notice release must have an immutable version and content digest. Material changes require fresh consent before the changed processing begins. Do not pre-check consent, infer it from continued use, or combine it with acceptance of general terms.

## Consent state machine

Allowed states for an account's biometric preference:

1. `not_consented`: no biometric processing; no template exists.
2. `consented_pending`: affirmative consent is recorded for one exact notice version; enrolment has not completed.
3. `active`: consent is still current and a validated encrypted template exists.
4. `withdrawn`: biometric processing is blocked immediately; active template material is cryptographically erased/deleted.
5. `deletion_pending`: only for a documented, retryable deletion workflow; verification remains blocked.
6. `deleted`: template material is absent; minimal consent/security evidence is retained only for the approved retention period.

Every transition must be server-authorized, atomic where possible, idempotent, and auditable without logging biometric payloads. No transition may silently move a withdrawn user back to active. Re-enrolment requires a fresh affirmative consent event.

## Required server contract

- `GET /api/biocore/status`: disclose availability only; never imply enrolment is active from a global feature flag.
- `GET /api/biocore/consent`: authenticated, no-store response with the current notice version, digest, and the user's minimal consent state.
- `POST /api/biocore/consent`: accept only a strict affirmative/decline enum and notice version; derive user and timestamp server-side; reject stale notice versions; require recent re-authentication for consent and withdrawal.
- `POST /api/biocore/enroll`: remain disabled until all model, liveness, encryption, privacy, and security gates pass. When eventually enabled, require an active consent record and a short-lived server-issued challenge. Do not trust client-supplied identity, template, model, or liveness assertions.
- `POST /api/biocore/withdraw`: immediately disable verification for the account, revoke challenges, erase the encrypted template/key material, and record the outcome. A retryable failure must leave the account blocked.
- `DELETE /api/biocore/enrollment`: idempotent deletion endpoint; do not report success until deletion or cryptographic erasure is verified. Separate minimal consent/audit evidence from biometric material.

All routes must authenticate the existing Supabase identity and the installed-app credential at the route boundary, use Node.js runtime, rate-limit, return generic non-sensitive errors, and set `Cache-Control: no-store`. Never expose a service-role key or database secret to the browser.

## Data model review required before implementation

The existing `biocore.enrollments` table contains a consent notice version and timestamp, but it is not yet a sufficient immutable consent ledger. In particular, it does not preserve a complete versioned record of each consent/decline/withdrawal event, a notice digest, purpose scope, or the policy version applied at the time.

Before adding a migration, reconcile the production Supabase migration history against repository SQL files. The known mismatch (production migration records outnumbering repository files) makes a normal migration push unsafe. Do not reset, replay, bulk-repair, or mark migrations applied as a shortcut.

After reconciliation, propose a separately reviewed additive schema change with these properties:

- an append-only consent event ledger keyed to the authenticated user, with event type, notice version and digest, purpose scope, server timestamp, policy version, and correlation ID;
- a current-state projection that can be derived/reconciled from the event ledger;
- explicit foreign keys, bounded indexes, RLS enabled, no client-role policies, and narrowly scoped database grants;
- a documented deletion strategy that removes template ciphertext and any per-user data-encryption key while preserving only approved minimal audit evidence;
- no raw image, video, face crop, embedding, or biometric template in the consent ledger or security logs.

Do not add a broad service-role grant. Select a least-privilege server-side database access design and prove its grants before wiring routes.

## Template protection requirements

No template may be persisted until envelope encryption is implemented and reviewed. Use authenticated encryption with a unique nonce and authenticated associated data binding at least the user ID, enrollment ID, template format version, and model version. Keep key-encryption keys outside the database in a managed KMS or equivalent secret boundary; store only ciphertext, nonce/tag as required by the chosen format, and a non-secret key version. Define rotation, backup, restore, key compromise, and cryptographic-erasure procedures. Never log plaintext templates or encryption material.

## Verification and test requirements

Before any production enrolment:
- tests prove unauthenticated, wrong-user, invalid-PWA, stale-notice, declined, withdrawn, expired-consent, and deleted states fail closed;
- tests prove duplicate requests and retries are idempotent and concurrent enrolments cannot create multiple active templates;
- tests prove withdrawal blocks verification before asynchronous deletion completes;
- tests prove deletion removes ciphertext and makes any retained key unusable;
- tests prove no biometric payloads or secrets enter logs, analytics, traces, crash reports, or client storage;
- tests prove database roles cannot read or mutate BioCore data except through the reviewed server path;
- tests cover account deletion, retention expiry, incident response, and restoration from backup.

Use synthetic fixtures only. Never use real customer face data, real KYC files, real financial actions, or production user records for development or testing.

## Implemented database layer (isolated validation required)

The additive migration `20261213190000_biocore_consent_ledger_lifecycle.sql` introduces:

- `biocore.consent_notices`: immutable, versioned notice body, SHA-256 digest, purpose, and policy version. No notice is published or seeded by this migration; a real notice must pass privacy/legal approval first.
- `biocore.consent_events`: append-only grant, decline, and withdrawal history with server timestamp, notice digest/version, policy version, correlation ID, and idempotency key. Account deletion anonymises the user reference through the narrowly permitted FK action.
- `biocore.consent_state`: a mutable current-state projection used as the authorization gate. It is not a substitute for the event ledger.
- Restricted `public.zynth_biocore_*` RPC wrappers. Only `service_role` can execute them; the underlying `biocore` schema/tables remain inaccessible directly to application roles. The wrappers are SECURITY DEFINER with a fixed search path and fully qualified private objects.
- Atomic consent recording, idempotent withdrawal, pending-enrolment creation, challenge expiry, database-side ciphertext clearing on decline/withdrawal, and an atomic per-user fixed-window rate limiter.
- The account security page can display the published notice and current ledger state, record an explicit agree/decline choice only when the server-side consent release flag is enabled, and offer withdrawal for an existing consent. The biometric activation button remains hard-disabled independently.
- Authenticated Next.js consent read/write and withdrawal routes. Mutations require the installed-app credential, same-origin request, recent Supabase Auth authentication, strict small JSON payloads, server-derived user/timestamps/policy values, idempotency keys, and server-only Supabase credentials. Consent writes are rejected unless the exact notice version is currently published.

The migration deliberately does **not** provide a template activation/completion function. The consent/withdrawal APIs can only record decisions against a published approved notice; this migration seeds no notice, so consent opt-in remains unavailable until the real notice is approved and published. The enrolment API remains HTTP 503. No model output or client-supplied biometric payload is accepted. Clearing a ciphertext column is not equivalent to deleting a KMS key: a managed envelope-encryption provider, per-enrolment key lifecycle, cryptographic erasure, rotation and restore procedures remain required before a real template can be activated.

GitHub Actions runs the original private-schema migration followed by this additive migration against a disposable PostgreSQL 17.6 service. The database test uses synthetic Auth users, a synthetic notice and synthetic ciphertext only. It checks consent idempotency, pending enrolment, withdrawal, challenge expiry, ciphertext clearing, append-only ledger behaviour, account-deletion anonymisation, RLS, and RPC/table privileges. This CI database is isolated and contains no production records.

This branch is not production-connected. Do not apply the migration to `hrm-production` or ZYNTH production (or any production database) until the actual migration history is reconciled, the isolated PostgreSQL test passes, the API boundary is reviewed, and the separate security/privacy/KMS/model gates are closed.

## Explicit blockers

The following must be closed before implementation can be connected to real accounts:

1. Reconcile migration history and review the exact additive schema diff.
2. Select and verify a suitable managed key-management design and least-privilege database access.
3. Complete privacy impact and legal review for the actual processing purposes, regions, processors, retention, and user rights.
4. Complete model provenance/licence review and independent demographic performance and presentation-attack testing.
5. Benchmark the actual production runtime, resource limits, cold starts, concurrency, and failure behaviour.
6. Obtain independent qualified security review of the end-to-end flow.
7. Approve a separate, staged production activation release with a non-biometric fallback and a tested kill switch.

Until all blockers are closed, keep all BioCore processing flags false and all enrolment/verification routes fail-closed.
