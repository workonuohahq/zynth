# BioCore key-management decision

Status: no production key provider selected; template persistence remains disabled.

## Supabase Vault assessment

Supabase Vault stores secrets using authenticated encryption and keeps the project root encryption key outside the database. It is useful for protecting application secrets, but it is not yet approved as BioCore's per-enrolment cryptographic-erasure mechanism.

Reasons:
- Vault is currently listed by Supabase as Public Alpha.
- Vault uses a project-level root encryption key, not a separately destroyable root key per enrolment.
- Deleting a Vault secret removes it from the live secrets/decrypted-secrets interface, but Supabase documents that backups and restores preserve the project root key and encrypted data. A historical backup can therefore preserve an old wrapped enrolment key.
- A deleted key record in the live database is not proof that all retained backups, WAL/PITR history, replicas or exports can no longer recover it.
- Supabase does not recommend new use of pgsodium's server key-management or transparent-column-encryption features; pgsodium is pending deprecation.

References:
- https://supabase.com/docs/guides/database/vault
- https://supabase.com/docs/guides/database/extensions/pgsodium
- https://supabase.com/docs/guides/platform/backups

## Required design before production storage

The production key provider must support:
1. A unique data-encryption key for each enrolment.
2. Envelope wrapping under a key boundary separate from the biometric database rows.
3. Authenticated key-version metadata and context binding.
4. A documented, independently verifiable per-enrolment key destruction operation.
5. Backup, restore, replication and export semantics that do not silently resurrect destroyed keys.
6. Rotation, compromise response, least-privilege access and auditable key operations.

If a managed provider is not acceptable, ZYNTH must build and operate a dedicated key service with a separately secured root of trust and documented availability, backup and destruction controls. A key stored only in the same Supabase database as the ciphertext is not an acceptable substitute. A single Vercel environment variable used as a global KEK is also not sufficient evidence of per-enrolment cryptographic erasure.

Until this design is reviewed and tested, the AES-256-GCM module remains a tested cryptographic primitive only. No template is written to Supabase, no KMS claim is made, and withdrawal does not claim cryptographic erasure.
