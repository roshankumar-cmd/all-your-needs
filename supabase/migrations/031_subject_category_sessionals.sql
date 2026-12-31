-- Add subject category ('theory' | 'sessional') so Syllabus and Today's Overview
-- can separate Theory subjects from Sessional / Lab subjects cleanly.

alter table public.subjects
  add column if not exists category text not null default 'theory'
  check (category in ('theory', 'sessional'));

create index if not exists idx_subjects_category
  on public.subjects (category);
