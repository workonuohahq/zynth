# ZYNTH BioCore — private deployment architecture

Status: architecture and integration review
Target branch: `main`
Runtime status: not implemented; biometric processing disabled
Production database: unchanged
Production application: unchanged

## Objective

Build ZYNTH-owned biometric verification infrastructure. ZYNTH controls the capture workflow, challenge lifecycle, model runtime, matching decisions, biometric storage, retention and audit. No external biometric verification API is used.

The hosting platform is infrastructure only; it is not a biometric decision provider.

## Current production baseline

- Application: Next.js 14 / React 18 on Vercel.
- Authentication and application database: Supabase PostgreSQL 17, region `eu-west-1`.
- Existing login: Supabase password sign-in in `components/login-form.tsx`.
- Existing request protection: `middleware.ts` validates Supabase identity and the PWA credential for protected APIs.
- Existing device/session controls: `app/api/security/session/route.ts` and `lib/pwa/server.ts`.
- Existing security UI: `app/dashboard/security/page.tsx`.
- Existing production deployment is healthy on `main`.

The current login and PWA flow must remain the source of account identity and device/session authorization. BioCore must not create a parallel account or session system.

## Deployment topology

Vercel and Render do not share a private network. A Render private service is reachable only by services on the same Render private network. Therefore, a Vercel application cannot call the private inference service directly.

Use this topology:

1. **ZYNTH application on Vercel** — authenticates the user with the existing Supabase flow and authorizes the requested biometric operation.
2. **BioCore Gateway on Render** — a minimal public HTTPS ingress. It accepts only short-lived, single-use, cryptographically signed tickets issued by ZYNTH server-side. It does not perform face recognition and does not expose model administration.
3. **BioCore Engine on Render Private Service** — the only service that loads face detection, embedding and presentation-attack detection (PAD) models. It has no public URL and accepts traffic only from the gateway over Render private networking.
4. **BioCore private data store** — dedicated, isolated persistence for encrypted biometric templates and challenge/replay state. No face templates or capture media are written to ordinary public Supabase profile tables.

The gateway is a network boundary, not a biometric provider. Browser code must never receive long-lived secrets, private keys, database credentials or direct engine access.

### Gateway requirements

- TLS for every public request.
- Asymmetric, short-lived, purpose-bound tickets signed by the ZYNTH server.
- Tickets bind user pseudonymous subject ID, operation, challenge ID, expiry, maximum payload and one-time nonce.
- Atomic nonce consumption and replay rejection.
- Strict request-size, frame-count, duration and content-type limits.
- Rate limits per account, device and source.
- No request-body, frame, embedding, template or credential logging.
- In-memory capture buffering only; delete buffers on completion, error and timeout.
- Gateway-to-engine authentication over the Render private network.
- Generic public error messages; detailed internal reason codes remain access-controlled.
- Health endpoints reveal no configuration, model paths, versions of dependencies or secret state.

## Region and data boundary

Render currently offers Frankfurt as its European region. Supabase is in `eu-west-1` (Ireland), and the services are on different providers and private networks. Do not assume private connectivity between them.

Keep the biometric vault under BioCore's own access boundary. Do not move biometric templates into Supabase as a shortcut. Before any real enrolment, complete a data-flow map, retention schedule, cross-border transfer assessment and Nigeria Data Protection Act 2023 impact assessment. Confirm contractual processing terms and exact data residency for the chosen hosting plan.

Render private services and persistent disks require paid compute/storage features. Confirm the workspace plan and current costs before provisioning. Do not create paid infrastructure silently.

## Model selection policy

No model is approved for production yet.

Candidate evaluation may include:
- OpenCV YuNet for face detection.
- OpenCV SFace for 1:1 face embeddings.
- MiniFASNet / Silent-Face-Anti-Spoofing as one PAD research candidate.

Important limitations:
- Model source-code licence and model-weight licence must be checked separately, at the exact pinned artifact and version.
- InsightFace pretrained model packs must not be assumed commercially usable; some are restricted to non-commercial research.
- Open-source PAD code is not proof of robust anti-spoofing. The MiniFASNet candidate has no independent laboratory evaluation established in this project.
- A blink, smile or head-turn challenge alone is not presentation-attack detection.
- No model may be enabled for real user verification until it has documented provenance, reproducible benchmarks, attack testing and demographic performance evaluation using lawfully collected, consented test data.

Model files and test captures must never be committed to the public repository. Pin model artifacts by immutable version and cryptographic digest, retain licence notices, and keep model loading disabled by default.

## Biometric data handling

- Do not persist raw video, selfies or camera frames by default.
- Process capture buffers in memory and destroy them promptly.
- Store only the minimum encrypted face representation and operational metadata needed for 1:1 verification.
- Use envelope encryption with keys held outside the database and separate from application secrets.
- Never expose templates to the browser, admin UI, support users or ordinary application queries.
- Maintain user consent/notice version, grant/withdrawal timestamps, model version, outcome and non-sensitive security event references.
- Provide enrolment withdrawal, deletion, re-enrolment and a non-biometric alternative.
- Treat embeddings and derived face representations as sensitive biometric personal data even when photographs are not retained.

## Fail-closed API contract

Until the engine, gateway, key management, model evaluation and security tests are complete:
- All BioCore verification and enrolment operations return a disabled/unavailable response.
- No API response may report a successful biometric match.
- No existing login, withdrawal, beneficiary, KYC, PIN or PWA decision may depend on BioCore.
- Missing configuration, expired tickets, unavailable engine, unknown model version or verification uncertainty must never be interpreted as success.

## Integration sequence

1. Establish private compute and gateway; prove network isolation with a non-biometric health-only service.
2. Implement ticket signing, one-time challenge state, replay prevention, rate limiting and audit events.
3. Add model adapters behind an explicit disabled feature flag.
4. Evaluate detector, embedding and PAD artifacts, licences and accuracy before accepting any biometric input.
5. Build optional enrolment and verification UI in the existing Security Center.
6. Add server-side session step-up only after an end-to-end security design review. Preserve the existing password and recovery paths.
7. Add transaction-specific step-up only after exact action/amount/currency/beneficiary binding and atomic consumption tests.
8. Run privacy, security, demographic and regression assessments; then internal test accounts, followed by a small consenting cohort.

## Release and change safety

- Work from `main` as requested, but treat every push as a production Vercel deployment.
- Keep the Next.js application behaviour unchanged while building the isolated service.
- Do not add biometric runtime dependencies to the Vercel application unless a reviewed integration requires them.
- Do not add production secrets until the hosting service and key design are approved.
- Do not apply, repair or reorder Supabase migration history. The repository and live migration histories have not been reconciled.
- Do not purge or rewrite existing user, financial, KYC, security, device/session or migration records.
- Keep biometric feature activation disabled until all release gates pass.

## Current blockers before infrastructure provisioning

- Render account connection and workspace plan have not been confirmed.
- Exact compute size and recurring cost have not been approved.
- A Render public gateway plus private engine topology is required because Vercel cannot directly reach Render's private network.
- Model-weight provenance and PAD performance require formal evaluation.
- Data protection impact assessment and cross-border processing review remain outstanding.
