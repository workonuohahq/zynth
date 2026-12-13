# ZYNTH BioCore foundation release

Status: isolated scaffold implemented; all biometric capabilities remain hard-disabled.
Target: GitHub → Vercel production; existing Supabase project.
The private BioCore schema has been applied to Supabase, but no biometric activation, real-user enrolment, face processing, or user data write has occurred.

## Runtime routes

- GET /api/biocore/status — authenticated status; all capabilities report disabled.
- POST /api/biocore/enroll — authenticates, then returns HTTP 503.
- POST /api/biocore/challenge — authenticates, then returns HTTP 503; no nonce is issued.
- POST /api/biocore/verify — authenticates, then returns HTTP 503; request bodies are not parsed.

Routes use the existing Supabase Auth server client and Node.js runtime. Existing middleware also applies the current protected-API/PWA credential policy. No second identity/session system or service-role key is introduced.

## Supabase schema

supabase/migrations/20261213161956_zynth_biocore_private_schema.sql is the source-of-truth migration applied to the production Supabase project. It creates a non-exposed biocore schema:
- enrollments: consent version, status, model/template versions and encrypted template bytes.
- challenges: purpose-bound metadata, SHA-256 nonce hash, expiry, bounded attempts, one-time state and optional action-context hash.
- security_events: minimal event metadata only.

RLS is enabled on all three tables; there are no policies and no grants to anon, authenticated, or service_role. Verification confirmed all three tables are empty and the application roles have no schema usage. The repository/database migration-history discrepancy remains unresolved; this one isolated additive migration does not reconcile it. Do not run supabase db push or bulk migration repair until a full reconciliation is completed. A dedicated least-privilege server database role and secure connection method remain future work.

## Tests

Run npm run test:biocore. CI now runs these checks before the production build. Tests assert the hard-disabled release policy, authenticated route ordering, absence of biometric payload parsing, generic unavailable responses, and schema isolation/RLS/grant constraints.

## Deliberately excluded

No camera capture, face template creation, model packages/weights, PAD/liveness claims, raw-media storage, enrolment UX, login fallback changes, transaction authorization, or user biometric data writes. Do not attempt to activate by setting an environment variable; the policy is hard-disabled in source.

## Release gates

1. Green CI and production build on the exact commit.
2. Reconcile the remaining repository/database migration history before any further schema changes.
3. Select model candidates only after provenance and source/weight licence review.
4. Benchmark CPU, memory, bundle, cold-start, payload and concurrency on the actual Vercel plan.
5. Complete independent presentation-attack and demographic performance testing.
6. Complete privacy impact, consent, retention, withdrawal/deletion and cross-border processing reviews.
7. Propose a separate activation change only after all gates pass.
