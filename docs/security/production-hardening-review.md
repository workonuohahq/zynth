# ZYNTH production hardening review

Review date: 2026-12-13
Scope: current Supabase project, GitHub repository, Vercel project and BioCore release foundation.

## Completed in this change set

- Next.js 16.5.1, React 19.3.1, Node.js 22 and TypeScript 5.9.3.
- Duplicate Next.js configs consolidated; Next.js 16 proxy convention and asynchronous request APIs migrated.
- npm lockfile committed; CI now uses npm ci, a high/critical dependency audit, BioCore tests, TypeScript check and production build.
- Lockfile-backed CI passed; Vercel preview reached READY.
- Private biocore schema created with enrolments, challenge metadata and minimal security-event tables.
- RLS enabled; no policies and no grants to anon, authenticated or service_role.
- Verified all three BioCore tables are empty and the three application roles lack schema usage.
- BioCore remains hard-disabled. No image/video capture, biometric inference or user enrolment is possible.

## Supabase findings to remediate in a separate, reviewed programme

The live Supabase security advisor returned:

| Finding | Count | Priority / action |
|---|---:|---|
| SECURITY DEFINER functions executable by authenticated | 157 | High review priority. Inspect each function body, owner, search_path, auth/role checks and intended caller. Revoke generic execute only function-by-function after checking app dependencies. Do not blanket-revoke. |
| RLS enabled but no policy | 29 | Confirm each table is intentionally inaccessible to API roles or private/internal. Do not add permissive policies just to clear the warning. |
| Leaked-password protection disabled | 1 | Enable Supabase Auth compromised-password protection after confirming password reset/signup UX and user communications. |
| Unindexed foreign keys | 33 | Prioritise hot paths; add indexes only after query-plan and workload review. |
| RLS auth function init-plan warnings | 7 | Use stable (select auth.uid()) / (select auth.<function>()) patterns where semantically equivalent; test policies carefully. |
| Unused indexes | 44 | Review over a representative workload window before removal. Some indexes serve rare but critical admin/settlement paths. |
| Multiple permissive policies | 4 | Review policy overlap on public.users; preserve intended admin and owner access while minimising policy expansion. |

The health advisor returned no health lints at the time of review.

## Migration history integrity

Before the BioCore migration, the production database had 156 migration records while the repository contained 118 migration files, with only 5 exact version/name matches. The isolated BioCore migration is recorded in both the database and repository, but this does not reconcile the historical mismatch.

Do not run supabase db push, bulk replay, reset, or migration-history repair until every production migration has been mapped to the SQL that created it and the live schema has been compared with a clean reconstruction. Preserve financial, user, KYC, withdrawal, settlement, device/session and audit data.

## Release controls and follow-up

1. Merge the tested framework upgrade only after the final PR checks and preview are green.
2. Monitor Vercel production errors, function latency and auth/session failures after release; retain the previous READY deployment for rollback.
3. Establish a dedicated staging Supabase project and synthetic test identities before end-to-end tests of deposits, withdrawals, crypto callbacks, settlements, KYC, referrals, admin and trader workflows.
4. Audit the 157 SECURITY DEFINER functions by category and test authorisation boundaries; include SQL tests for cross-user and non-admin calls.
5. Enable leaked-password protection after validating the user journey.
6. Reconcile migration history and create a clean schema baseline without deleting production records.
7. Before biometric enrolment, complete DPIA/legal review, key management/rotation, retention/deletion controls, independent PAD testing and demographic performance evaluation.
8. Keep biometric login, enrolment and verification disabled until every gate passes. Biometrics must not independently approve financial transactions.

## Explicit non-changes

No existing financial schema, balances, user records, KYC records, payment provider settings, withdrawal/settlement records, user auth settings or existing security/session data were modified by the BioCore schema migration.
