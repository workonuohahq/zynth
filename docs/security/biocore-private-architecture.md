# ZYNTH BioCore — Vercel + GitHub + Supabase architecture

Status: implementation architecture approved for the existing stack
Target branch: `main`
Runtime status: biometric processing not implemented; all biometric operations must remain disabled
Production database: private BioCore schema added; no existing records changed
Production application behaviour: unchanged

## Product goal

Build ZYNTH-owned biometric verification without AWS Rekognition, Smile ID, FACEIO, Render, or another hosted biometric provider.

The complete application-side system must use only the existing stack:

- **GitHub** — source control, code review, CI, dependency and security checks.
- **Vercel** — Next.js application, authenticated server-side BioCore API routes, and any inference that passes the resource and security gates.
- **Supabase** — PostgreSQL storage for encrypted biometric templates and challenge/replay/audit metadata, within an isolated non-exposed schema.

The existing Supabase Auth identity remains authoritative. BioCore must not create a second account or session system.

## Important hosting reality

Vercel Functions are serverless compute, not a permanently running private machine. Their endpoints are internet-reachable and must be protected by server-side authentication and authorization. They do not provide a private network boundary around an inference process in the same way as a private container service.

The current ZYNTH Vercel project is on the Hobby plan. The standard function baseline is 2 GB memory / 1 vCPU, a 250 MB function package-size limit (500 MB for Python), and a 4.5 MB request/response body limit. Vercel has beta options for Large Functions up to 5 GB with Fluid Compute, and 20 MiB request bodies; the larger body limit requires Performance memory (4 GB), which is not available on the current Hobby plan. Do not assume either beta is available to this project. Fluid Compute does not provide a GPU. These limits can change and must be rechecked before model deployment.

Consequences:

- Do not assume that a production-grade face/liveness model will fit or perform acceptably in the current Vercel plan.
- Do not upload full camera recordings through a Vercel route.
- Do not store raw selfies or video in Supabase Storage as a workaround.
- Begin with a small, measurable inference proof-of-concept and benchmark cold starts, warm latency, memory, bundle size, request size, and concurrency.
- If the chosen PAD model cannot meet the security and performance gates within Vercel's limits, stop. Do not weaken PAD or bypass the tests just to claim completion.

## Target topology

1. **ZYNTH browser app** — uses the existing login/session and device controls. Requests camera permission only after explicit user action and consent.
2. **Next.js BioCore routes on Vercel** — Node.js runtime only, server-side authentication, authorization, input validation, rate limits, challenge validation, model invocation and cryptographic operations. No service secrets or model decision keys reach the browser.
3. **BioCore inference module** — an isolated server-only package within the GitHub repository, loaded by a dedicated route. Start with model evaluation and test fixtures; keep all live operations behind a hard-disabled feature flag until approved.
4. **Supabase PostgreSQL** — isolated `biocore` schema for encrypted templates, enrolment state, challenges, one-time nonce consumption and minimal security audit metadata.
5. **GitHub Actions** — type checks, unit tests, route tests, security tests, dependency scanning and production build. Production remains deployed from `main` as requested.

No other hosting service or biometric vendor is part of this design.

## Supabase data boundary

Use a dedicated schema such as `biocore`, not the existing public profile tables.

Tables created by the isolated BioCore migration (no application grants or policies):

- `enrollments`: user UUID, status, consent/notice version, timestamps, model and template version, encrypted template bytes, encryption key version.
- `challenges`: opaque challenge ID, user UUID, purpose, created/expiry time, status and attempt count.
- `security_events`: minimal event type, result, model version, timestamp and correlation ID; never frames, templates, credentials or raw embeddings.

Security rules:

- Keep `biocore` outside the exposed Data API schemas.
- Revoke access from `anon` and ordinary `authenticated` clients. Grant only the minimum server-side database role access needed.
- Enable RLS as defence in depth wherever a table is exposed; do not rely on `TO authenticated` alone as row authorization.
- Never put the Supabase service-role key in a `NEXT_PUBLIC_` variable or browser bundle.
- Do not add broadly callable `SECURITY DEFINER` functions to `public`.
- Use parameterized queries and atomic database operations for nonce consumption, challenge state transitions and replay prevention.
- Store the face representation encrypted as opaque bytes (for example, authenticated AES-GCM ciphertext with a key version). Do not expose embeddings to normal profile queries or admin pages.
- Keep encryption keys in server-only Vercel environment variables, separate from the Supabase service-role credential; never commit or paste secrets into chat. Document key rotation and recovery before enrolment.
- Do not use pgvector for this first 1:1 verification design. A decrypted template should be compared only inside the server-side verification process; similarity search is not required.

The live database migration history and repository migration history remain inconsistent. One isolated, additive BioCore schema migration has been applied and recorded; it does not modify existing financial, user, KYC, security, device/session or audit records. Do not run bulk supabase db push, repair migration history, or apply unrelated migrations until the mismatch is reconciled.

## Biometric media and retention

- Capture only after explicit opt-in and clear notice.
- Send a tightly bounded set of compressed frames to the authenticated Vercel route; never send an unbounded video.
- Process capture bytes in memory only and discard them on success, failure, timeout and exception.
- Do not persist raw images/video in Supabase tables, Supabase Storage, Vercel Blob, logs, traces or analytics.
- Treat face embeddings and derived representations as sensitive biometric personal data.
- Support withdrawal, deletion, re-enrolment and a non-biometric alternative.
- Complete the Nigeria Data Protection Act 2023 impact assessment, purpose/retention schedule, legal-basis and consent review, and any cross-border processing review before real-user enrolment.

## Model and anti-spoof policy

No face or PAD model is approved for production yet.

Candidate research can include OpenCV YuNet for detection, OpenCV SFace for 1:1 embeddings, and MiniFASNet / Silent-Face-Anti-Spoofing as a PAD candidate. The exact source-code and model-weight licences must be checked separately. Do not assume pretrained InsightFace model packs are commercially licensed.

A blink, smile, or head-turn challenge is not sufficient proof of liveness. PAD must be evaluated against print attacks, screen replay, injected camera streams, masks and other relevant presentation attacks. Evaluate false accept and false reject rates across representative demographic groups using lawfully collected, consented test data. Record the test methodology and thresholds.

Model artifacts must be pinned by immutable version and cryptographic digest, licence notices retained, and model loading disabled by default. Never commit model weights or biometric test media to this public repository.

## API and transaction safety

- All BioCore endpoints use the Node.js runtime, not Edge, until native/runtime compatibility is proven.
- Every request authenticates the existing Supabase user server-side and checks authorization for the specific operation.
- Use short-lived, purpose-bound challenges with an unpredictable nonce, strict expiry, attempt limits and atomic one-time consumption.
- Rate-limit by user, session/device and source; apply request body and frame-count caps.
- Do not log request bodies, image bytes, templates, embeddings, tokens or secrets.
- Generic public errors; detailed internal reason codes must not disclose whether a face/account exists.
- Fail closed: missing keys, expired/replayed challenge, model error, unknown model version, low confidence or timeout never means success.
- Biometrics may not independently authorize financial transactions. A future step-up must bind the exact action, amount, currency and beneficiary and be single-use.
- Preserve password, withdrawal PIN, recovery, KYC, existing session and PWA controls.

## Release gates

1. Confirm Vercel function runtime, bundle, payload and plan limits.
2. Build a non-biometric route and test harness with all biometric operations returning unavailable.
3. Run inference proof-of-concept in isolated test fixtures only; benchmark cold/warm latency, memory, CPU, bundle size, payload and concurrency.
4. Verify model code and weights licensing and provenance.
5. Complete PAD attack testing and demographic performance evaluation.
6. Reconcile the remaining Supabase migration-history mismatch before further schema work.
7. Implement encryption/key rotation, RLS/grants, challenge lifecycle, atomic replay prevention, rate limits and audit controls.
8. Complete independent security review, privacy impact assessment and regression testing.
9. Test internal consenting accounts with no financial authority.
10. Only after written release approval may enrolment be enabled for a small consenting cohort. Keep financial transaction authorization separate.

## Current state

- Existing login, session and PWA code remains authoritative.
- The private biocore schema and three empty tables exist in Supabase; RLS is enabled and no application role has schema/table grants.
- No raw biometric data has been collected or stored.
- No face matching or PAD model has been enabled.
- The isolated schema is deployed, but the app has no database access to it and all biometric APIs remain disabled.
- The next implementation work must stay inside this Vercel/GitHub/Supabase boundary.
