-- ============================================================================
-- Migration 024: Add unit_name to class_notes
-- Allows admins to label class notes by unit name directly (with suggestions
-- from syllabus_topics) instead of only unit number. Existing unit_number
-- remains nullable for backwards compatibility with previously published rows.
-- ============================================================================

alter table public.class_notes
  add column if not exists unit_name text;
