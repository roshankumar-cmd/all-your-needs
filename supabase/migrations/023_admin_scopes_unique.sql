-- ============================================================================
-- Migration 023: Prevent duplicate admin_scopes rows per (user, branch, sem, subject)
-- Uses Postgres 15+ UNIQUE NULLS NOT DISTINCT so NULL wildcards are deduplicated.
-- ============================================================================

alter table public.admin_scopes
  add constraint admin_scopes_unique_scope
  unique nulls not distinct (user_id, branch_id, semester_id, subject_id);
