-- Add nullable sort_order to all 7 non-syllabus live content tables so Main Admin
-- can drag-and-drop tiles to set custom display order.
-- Nullable with NULLS FIRST ensures newly published items still appear at the top
-- automatically until manually reordered.

alter table public.daily_updates add column if not exists sort_order integer;
alter table public.class_notes add column if not exists sort_order integer;
alter table public.assignments add column if not exists sort_order integer;
alter table public.important_questions add column if not exists sort_order integer;
alter table public.exams add column if not exists sort_order integer;
alter table public.opportunities add column if not exists sort_order integer;
alter table public.announcements add column if not exists sort_order integer;
