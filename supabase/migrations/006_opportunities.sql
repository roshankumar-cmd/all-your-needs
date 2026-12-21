-- ============================================================================
-- All Your Needs — Opportunities / Hackathons Section (006_opportunities.sql)
-- Adds `opportunities` table (branch/semester optional = open to all batches),
-- updates `documents`, `pending_edits`, and `admin_scopes` for full approval
-- workflow + PDF brochure uploads.
-- ============================================================================

create table if not exists public.opportunities (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.academic_sessions(id) on delete cascade,
  -- NULL semester_id means open to all semesters; NULL branch_id means all branches
  semester_id uuid references public.semesters(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  title text not null,
  opportunity_type text not null default 'hackathon' check (
    opportunity_type in ('hackathon', 'internship', 'workshop', 'competition', 'scholarship', 'event', 'other')
  ),
  organizer text,
  mode text, -- e.g. 'Online', 'Offline', 'Hybrid'
  location text,
  prize_pool text,
  team_size text,
  registration_deadline timestamptz,
  event_start_date date,
  event_end_date date,
  details text,
  registration_url text check (
    registration_url is null or registration_url ~* '^https?://'
  ),
  -- Array of { label: string, url: string }
  external_links jsonb not null default '[]'::jsonb,
  published_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_opportunities_lookup
  on public.opportunities (session_id, registration_deadline asc, event_start_date asc);

create index if not exists idx_opportunities_type
  on public.opportunities (opportunity_type);

drop trigger if exists trg_opportunities_updated_at on public.opportunities;
create trigger trg_opportunities_updated_at
  before update on public.opportunities
  for each row execute function public.set_updated_at();

-- Enable RLS & grants (Public Read, Main Admin Write)
alter table public.opportunities enable row level security;
grant select on table public.opportunities to anon, authenticated;
grant insert, update, delete on table public.opportunities to authenticated;

drop policy if exists "opportunities_public_read" on public.opportunities;
create policy "opportunities_public_read"
  on public.opportunities for select
  to anon, authenticated
  using (true);

drop policy if exists "opportunities_main_admin_insert" on public.opportunities;
create policy "opportunities_main_admin_insert"
  on public.opportunities for insert
  to authenticated
  with check (private.is_main_admin());

drop policy if exists "opportunities_main_admin_update" on public.opportunities;
create policy "opportunities_main_admin_update"
  on public.opportunities for update
  to authenticated
  using (private.is_main_admin())
  with check (private.is_main_admin());

drop policy if exists "opportunities_main_admin_delete" on public.opportunities;
create policy "opportunities_main_admin_delete"
  on public.opportunities for delete
  to authenticated
  using (private.is_main_admin());

-- Allow 'opportunities' in documents.entity_type
alter table public.documents
  drop constraint if exists documents_entity_type_check;
alter table public.documents
  add constraint documents_entity_type_check
  check (entity_type in (
    'daily_updates', 'class_notes', 'assignments', 'syllabus_topics',
    'important_questions', 'exams', 'opportunities'
  ));

-- Allow 'opportunities' in pending_edits with nullable semester_id & subject_id
alter table public.pending_edits
  drop constraint if exists pending_edits_entity_type_check;
alter table public.pending_edits
  add constraint pending_edits_entity_type_check
  check (entity_type in (
    'daily_updates', 'class_notes', 'assignments', 'syllabus_topics',
    'important_questions', 'exams', 'opportunities'
  ));

alter table public.pending_edits
  alter column semester_id drop not null,
  alter column subject_id drop not null;

alter table public.pending_edits
  drop constraint if exists pending_edits_scope_required_check;
alter table public.pending_edits
  add constraint pending_edits_scope_required_check
  check (
    entity_type = 'opportunities'
    or (semester_id is not null and subject_id is not null)
  );

-- Add granular permission toggle for opportunities on admin_scopes
alter table public.admin_scopes
  add column if not exists can_manage_opportunities boolean not null default true;

-- Update scope check function to support opportunities (branch/sem optional, no subject)
create or replace function private.can_submit_for_scope(
  p_entity_type text,
  p_branch_id uuid,
  p_semester_id uuid,
  p_subject_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.admin_profiles ap
    where ap.user_id = (select auth.uid())
      and ap.is_active = true
      and (
        ap.role = 'main_admin'
        or ap.has_all_access = true
        or exists (
          select 1
          from public.admin_scopes s
          where s.user_id = (select auth.uid())
            and (s.branch_id is null or s.branch_id = p_branch_id)
            and (s.semester_id is null or s.semester_id = p_semester_id)
            and (
              p_entity_type = 'opportunities'
              or s.subject_id is null
              or s.subject_id = p_subject_id
            )
            and (
              (p_entity_type = 'daily_updates' and s.can_manage_daily) or
              (p_entity_type = 'class_notes' and s.can_manage_notes) or
              (p_entity_type = 'assignments' and s.can_manage_assignments) or
              (p_entity_type = 'syllabus_topics' and s.can_manage_syllabus) or
              (p_entity_type = 'important_questions' and s.can_manage_questions) or
              (p_entity_type = 'exams' and s.can_manage_exams) or
              (p_entity_type = 'opportunities' and s.can_manage_opportunities)
            )
        )
      )
  );
$$;
