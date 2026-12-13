# BioCore database boundary

The production schema is managed by supabase/migrations/20261213161956_zynth_biocore_private_schema.sql.

The biocore schema is intentionally not exposed through the Supabase Data API. RLS is enabled on all tables, no client policies exist, and no privileges are granted to anon, authenticated, or service_role. The three tables were verified empty after deployment.

Do not add grants or policies until a separately reviewed server-only access design exists. Do not run bulk migration replay or supabase db push until the historical production/repository migration mismatch is reconciled.

BioCore runtime APIs remain hard-disabled. This schema is storage groundwork only; it does not enrol users or process biometric data.
