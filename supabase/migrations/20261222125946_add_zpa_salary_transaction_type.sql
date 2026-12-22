-- Add a dedicated transaction type for ZPA salary credits.
-- Keep this in its own migration so the new enum value is committed before
-- the salary processor function references it in the next migration.
alter type public.transaction_type add value if not exists 'zpa_salary';
