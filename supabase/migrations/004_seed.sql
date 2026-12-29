-- ============================================================================
-- All Your Needs — Core Seed Data (004_seed.sql)
-- Branches (CSE, IT, ECE, MECH), Semesters (1-8), and current Academic Session.
-- Safe to re-run (idempotent).
-- ============================================================================

insert into public.branches (code, name, short_label, sort_order, is_active)
values
  ('cse', 'Computer Science & Engineering', 'CSE', 1, true),
  ('it', 'Information Technology', 'IT', 2, true),
  ('ece', 'Electronics & Communication Engineering', 'ECE', 3, true),
  ('mech', 'Mechanical Engineering', 'MECH', 4, true)
on conflict (code) do update set
  name = excluded.name,
  short_label = excluded.short_label,
  sort_order = excluded.sort_order;

insert into public.semesters (number, label, is_active, is_default)
values
  (1, 'Semester 1', true, true),
  (2, 'Semester 2', true, false),
  (3, 'Semester 3', false, false),
  (4, 'Semester 4', false, false),
  (5, 'Semester 5', false, false),
  (6, 'Semester 6', false, false),
  (7, 'Semester 7', false, false),
  (8, 'Semester 8', false, false)
on conflict (number) do update set
  label = excluded.label;

insert into public.academic_sessions (label, starts_on, ends_on, is_current)
select
  '2026-27',
  '2026-08-01',
  '2027-06-30',
  not exists (
    select 1 from public.academic_sessions where is_current = true and label <> '2026-27'
  )
on conflict (label) do nothing;

