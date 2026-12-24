-- Add optional public update_note column to all 8 live content tables
-- so "Short note about this update" entered by admins displays on the student portal.

alter table public.daily_updates add column if not exists update_note text;
alter table public.class_notes add column if not exists update_note text;
alter table public.assignments add column if not exists update_note text;
alter table public.syllabus_topics add column if not exists update_note text;
alter table public.important_questions add column if not exists update_note text;
alter table public.exams add column if not exists update_note text;
alter table public.opportunities add column if not exists update_note text;
alter table public.announcements add column if not exists update_note text;
