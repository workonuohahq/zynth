# ZYNTH BioCore foundation release

Status: isolated scaffold committed; all biometric capabilities hard-disabled.
Target: existing GitHub main → Vercel production; existing Supabase project.
No biometric activation, real-user enrolment, face processing, or production database schema change is included.

## Runtime routes

- GET /api/biocore/status — authenticated status; all capabilities report disabled.
- POST /api/biocore/enroll — authenticates, then returns HTTP 503.
- POST /api/biocore/challenge — authenticates, then returns HTTP 503; no nonce is issued.
- POST /api/biocore/verify — authenticates, then returns HTTP 503; request bodies are not parsed.

Routes use the existing Supabase Auth server client and Node.js runtime. Existing middleware also applies the current protected-API/PWA credential policy. No second identity/session system or service-role key is introduced.

## Data model draft

supabase/biocore/schema-draft.sql defines a non-exposed biocore schema:
- enrollments: consent version, status, model/template versions and encrypted template bytes.
- challenges: purpose-bound metadata, SHA-256 nonce hash, expiry, bounded attempts, one-time state and optional action-context hash.
- security_events: minimal event metadata only.

RLS is enabled; no client policies or runtime grants are created. This is intentionally not an executable production migration. The known repository/database migration-history discrepancy must be reconciled first. A dedicated least-privilege server database role and secure connection method remain future work.

## Tests

Run npm run test:biocore. CI now runs these checks before the production build. Tests assert the hard-disabled release policy, authenticated route ordering, absence of biometric payload parsing, generic unavailable responses, and schema isolation/RLS/grant constraints.

## Deliberately excluded

No camera capture, face template creation, model packages/weights, PAD/liveness claims, raw-media storage, enrolment UX, login fallback changes, transaction authorization, or production DB writes. Do not attempt to activate by setting an environment variable; the policy is hard-disabled in source.

## Release gates

1. Green CI and production build on the exact commit.
2. Reconcile database migration history and prepare a separately reviewed, versioned migration.
3. Select model candidates only after provenance and source/weight licence review.
4. Benchmark CPU, memory, bundle, cold-start, payload and concurrency on the actual Vercel plan.
5. Complete independent presentation-attack and demographic performance testing.
6. Complete privacy impact, consent, retention, withdrawal/deletion and cross-border processing reviews.
7. Propose a separate activation change only after all gates pass.
