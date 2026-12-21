-- ============================================================================
-- All Your Needs — Academic Portal Schema (001_schema.sql)
-- Multi-branch (CSE, IT, ECE, MECH), multi-semester (1-8), multi-session,
-- shared common subjects + optional branch-specific overrides,
-- unified pending_edits queue for safe Main Admin approval workflow.
-- ============================================================================

-- Helper trigger for automatic updated_at timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. Academic Structure
-- ----------------------------------------------------------------------------

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9-]+$'),
  name text not null,
  short_label text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_branches_updated_at
  before update on public.branches
  for each row execute function public.set_updated_at();

create table if not exists public.semesters (
  id uuid primary key default gen_random_uuid(),
  number integer not null unique check (number between 1 and 8),
  label text not null,
  is_active boolean not null default true,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_semesters_updated_at
  before update on public.semesters
  for each row execute function public.set_updated_at();

create table if not exists public.academic_sessions (
  id uuid primary key default gen_random_uuid(),
  label text not null unique, -- e.g. '2026-27'
  starts_on date,
  ends_on date,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_academic_sessions_updated_at
  before update on public.academic_sessions
  for each row execute function public.set_updated_at();

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique, -- e.g. 'BSC101', 'ESC103'
  name text not null,
  short_name text not null,
  description text,
  credits numeric(3,1),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_subjects_updated_at
  before update on public.subjects
  for each row execute function public.set_updated_at();

-- Maps a subject to one or more (branch, semester, session) combinations.
-- Common 1st-year subjects simply get one row per branch sharing the same subject_id.
create table if not exists public.subject_offerings (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  session_id uuid not null references public.academic_sessions(id) on delete cascade,
  professor_name text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subject_id, branch_id, semester_id, session_id)
);

create index if not exists idx_subject_offerings_lookup
  on public.subject_offerings (branch_id, semester_id, session_id, is_active);

create index if not exists idx_subject_offerings_subject
  on public.subject_offerings (subject_id);

create trigger trg_subject_offerings_updated_at
  before update on public.subject_offerings
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Admin RBAC (Main Admin + Flexible Sub-Admin Scopes)
-- ----------------------------------------------------------------------------

create table if not exists public.admin_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role text not null default 'sub_admin' check (role in ('main_admin', 'sub_admin')),
  -- When true on a sub_admin, they may submit updates for every branch/sem/subject.
  -- When false, access is determined by rows in admin_scopes.
  has_all_access boolean not null default false,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_admin_profiles_updated_at
  before update on public.admin_profiles
  for each row execute function public.set_updated_at();

-- Flexible assignment rules for sub-admins.
-- A NULL column acts as a wildcard ("any"):
--   branch_id=CSE, semester_id=1, subject_id=NULL  -> All subjects in CSE Sem 1
--   branch_id=NULL, semester_id=1, subject_id=MATH -> Maths in Sem 1 across all branches
--   branch_id=ECE, semester_id=1, subject_id=PHYS  -> Physics in ECE Sem 1 only
create table if not exists public.admin_scopes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.admin_profiles(user_id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  semester_id uuid references public.semesters(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete cascade,
  can_manage_daily boolean not null default true,
  can_manage_notes boolean not null default true,
  can_manage_assignments boolean not null default true,
  can_manage_syllabus boolean not null default true,
  can_manage_questions boolean not null default true,
  can_manage_exams boolean not null default true,
  created_at timestamptz not null default now(),
  check (branch_id is not null or semester_id is not null or subject_id is not null)
);

create index if not exists idx_admin_scopes_user
  on public.admin_scopes (user_id);

-- ----------------------------------------------------------------------------
-- 3. Live Student-Facing Content Tables (Approved Only!)
--    branch_id IS NULL means shared across all branches offering the subject
--    in that (semester_id, session_id). Non-null limits to that single branch.
-- ----------------------------------------------------------------------------

create table if not exists public.daily_updates (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.academic_sessions(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  update_date date not null,
  class_overview text,
  homework_text text,
  homework_due_date date,
  highlights text,
  published_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_daily_updates_lookup
  on public.daily_updates (session_id, semester_id, update_date desc);

create index if not exists idx_daily_updates_subject
  on public.daily_updates (subject_id, update_date desc);

create trigger trg_daily_updates_updated_at
  before update on public.daily_updates
  for each row execute function public.set_updated_at();

create table if not exists public.class_notes (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.academic_sessions(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  topic_date date not null,
  summary text,
  content_markdown text,
  unit_number integer check (unit_number is null or unit_number between 1 and 20),
  published_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_class_notes_lookup
  on public.class_notes (session_id, semester_id, topic_date desc);

create index if not exists idx_class_notes_subject
  on public.class_notes (subject_id, topic_date desc);

create trigger trg_class_notes_updated_at
  before update on public.class_notes
  for each row execute function public.set_updated_at();

create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.academic_sessions(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  due_at timestamptz,
  professor_instructions text,
  how_to_make text,
  submission_mode text, -- e.g. 'Handwritten A4', 'PDF via Portal', 'Spiral Bound'
  max_marks numeric(5,2),
  published_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_assignments_lookup
  on public.assignments (session_id, semester_id, due_at asc);

create index if not exists idx_assignments_subject
  on public.assignments (subject_id);

create trigger trg_assignments_updated_at
  before update on public.assignments
  for each row execute function public.set_updated_at();

create table if not exists public.syllabus_topics (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.academic_sessions(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  unit_number integer not null default 1 check (unit_number between 1 and 20),
  unit_title text not null,
  topic_title text not null,
  notes text,
  status text not null default 'upcoming' check (status in ('upcoming', 'ongoing', 'completed')),
  sort_order integer not null default 0,
  published_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_syllabus_topics_lookup
  on public.syllabus_topics (session_id, semester_id, subject_id, unit_number, sort_order);

create index if not exists idx_syllabus_topics_status
  on public.syllabus_topics (status);

create trigger trg_syllabus_topics_updated_at
  before update on public.syllabus_topics
  for each row execute function public.set_updated_at();

create table if not exists public.important_questions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.academic_sessions(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  unit_number integer check (unit_number is null or unit_number between 1 and 20),
  question_text text not null,
  answer_hint text,
  marks text, -- e.g. '5 Marks', '10 Marks', 'Short Note'
  is_professor_marked boolean not null default false,
  professor_note text,
  published_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_important_questions_lookup
  on public.important_questions (session_id, semester_id, subject_id, is_professor_marked desc);

create trigger trg_important_questions_updated_at
  before update on public.important_questions
  for each row execute function public.set_updated_at();

create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.academic_sessions(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  exam_type text not null default 'mid_sem' check (exam_type in ('quiz', 'class_test', 'mid_sem', 'practical', 'end_sem', 'other')),
  exam_date date not null,
  start_time text, -- e.g. '10:00 AM'
  end_time text,   -- e.g. '12:00 PM'
  room text,
  syllabus_scope text,
  instructions text,
  published_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_exams_lookup
  on public.exams (session_id, semester_id, exam_date asc);

create index if not exists idx_exams_subject
  on public.exams (subject_id);

create trigger trg_exams_updated_at
  before update on public.exams
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Approved Document Attachments (public-docs bucket metadata)
-- ----------------------------------------------------------------------------

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in (
    'daily_updates', 'class_notes', 'assignments', 'syllabus_topics', 'important_questions', 'exams'
  )),
  entity_id uuid not null,
  bucket text not null default 'public-docs',
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null default 'application/pdf',
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 20971520),
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_documents_entity
  on public.documents (entity_type, entity_id);

-- ----------------------------------------------------------------------------
-- 5. Approval Queue (Sub-Admin Drafts, Pending Creates, Safe Edits, Deletes)
-- ----------------------------------------------------------------------------

create table if not exists public.pending_edits (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in (
    'daily_updates', 'class_notes', 'assignments', 'syllabus_topics', 'important_questions', 'exams'
  )),
  -- NULL when action = 'create'; points to the live row for 'update' / 'delete'
  target_id uuid,
  action text not null check (action in ('create', 'update', 'delete')),
  -- Denormalized scope fields for fast RLS validation and queue filtering
  session_id uuid not null references public.academic_sessions(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  -- Proposed record contents (JSON matching the target table fields)
  payload jsonb not null default '{}'::jsonb,
  -- Array of { storage_path, file_name, size_bytes, mime_type, bucket } waiting in pending-docs
  pending_files jsonb not null default '[]'::jsonb,
  -- Array of existing documents.id values proposed for removal upon approval
  removed_document_ids jsonb not null default '[]'::jsonb,
  summary_note text,
  status text not null default 'draft' check (status in ('draft', 'pending', 'approved', 'rejected')),
  submitted_by uuid not null references auth.users(id) on delete cascade,
  submitted_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (action = 'create' and target_id is null) or
    (action in ('update', 'delete') and target_id is not null)
  )
);

create index if not exists idx_pending_edits_status
  on public.pending_edits (status, created_at desc);

create index if not exists idx_pending_edits_submitter
  on public.pending_edits (submitted_by, status, created_at desc);

create index if not exists idx_pending_edits_target
  on public.pending_edits (entity_type, target_id);

create trigger trg_pending_edits_updated_at
  before update on public.pending_edits
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Immutable Audit Log
-- ----------------------------------------------------------------------------

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  action text not null, -- e.g. 'publish', 'approve', 'reject', 'update', 'delete', 'scope_change'
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at
  on public.audit_logs (created_at desc);
