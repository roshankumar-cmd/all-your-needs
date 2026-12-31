-- Add PYQ subsection flag to important_questions and clean up phantom unit_number = 1
alter table public.important_questions
  add column if not exists is_pyq boolean not null default false;

create index if not exists idx_important_questions_pyq
  on public.important_questions (session_id, semester_id, is_pyq);

-- Previous Admin UI initialized unit_number = 1 even though the Important Questions form has no Unit No. field
update public.important_questions
set unit_number = null
where unit_number = 1;
