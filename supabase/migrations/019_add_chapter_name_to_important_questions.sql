-- ============================================================================
-- Migration 019: Add chapter_name to important_questions
-- Allows admins to label important questions by chapter name instead of
-- unit number. Existing unit_number column remains nullable for backwards
-- compatibility with previously published rows.
-- ============================================================================

alter table public.important_questions
  add column if not exists chapter_name text;
