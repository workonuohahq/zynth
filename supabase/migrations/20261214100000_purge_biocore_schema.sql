-- ZYNTH no longer stores or processes face biometrics.
-- Production inventory confirmed all three BioCore tables are empty, with no
-- external foreign keys, routines, policies, triggers or dependent views.
-- Keep all non-BioCore application data untouched.
drop schema if exists biocore cascade;
