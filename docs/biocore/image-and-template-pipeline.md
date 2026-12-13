# BioCore image and encrypted-template pipeline

## Implemented primitives

- Server-side image decoding bounds input bytes, format, dimensions, pixel count and animation; applies EXIF orientation and converts to RGB in memory.
- Five-point similarity alignment maps a detected face into a 112×112 RGB crop using bilinear resampling.
- Template encryption uses AES-256-GCM with authenticated associated data binding user, enrolment, template format and model version. A managed key provider must create and wrap a unique data key; plaintext key bytes are zeroed after use.

## Remaining integration gates

These primitives are not a complete recognition system. A vetted detector must supply correctly ordered five-point landmarks; the model registry remains empty. No embedding checkpoint has passed rights and evaluation review. No PAD checkpoint or independently validated PAD adapter is present.

The crypto module is provider-agnostic. It does not treat a Vercel environment variable, Supabase database column or hard-coded key as a KMS. Production integration is blocked until a managed key-provider design is selected, its key deletion/backup/rotation semantics are verified, and the production database migration history is reconciled.

Raw image bytes and aligned crops must remain ephemeral. The only persistable biometric payload is the encrypted template envelope. Never log raw media, aligned pixels, plaintext embeddings, data keys or sensitive decryption context.

## Release status

No route, consent flag, model registry or production database is enabled by this work. Existing non-biometric authentication remains the fallback.
