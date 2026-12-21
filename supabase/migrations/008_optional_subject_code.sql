-- ============================================================================
-- Allow subjects without an official course code yet (008_optional_subject_code.sql)
-- In PostgreSQL, UNIQUE allows multiple NULL values, so multiple codeless subjects
-- never collide or overwrite each other.
-- ============================================================================

alter table public.subjects
  alter column code drop not null;
