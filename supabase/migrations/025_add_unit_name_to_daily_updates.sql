-- ============================================================================
-- Migration 025: Add unit_name to daily_updates
-- Allows admins to tag daily class overviews & homework with a unit name
-- (with live syllabus suggestions), displayed beside the subject badge on
-- Today's Overview and Homework.
-- ============================================================================

alter table public.daily_updates
  add column if not exists unit_name text;
