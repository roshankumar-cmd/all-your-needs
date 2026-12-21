-- ============================================================================
-- All Your Needs — Announcements Section (007_announcements.sql)
-- Adds `announcements` table (branch/semester optional = all batches),
-- supports priority levels, pinning, optional CTA link, and PDF attachments.
-- ============================================================================

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.academic_sessions(id) on delete cascade,
  semester_id uuid references public.semesters(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  title text not null,
  body text not null,
  priority text not null default 'normal' check (
    priority in ('normal', 'important', 'urgent')
  ),
  is_pinned boolean not null default false,
  announcement_date date not null default current_date,
  expires_on date,
  action_label text,
  action_url text check (
    action_url is null or action_url ~* '^https?://'
  ),
  published_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_announcements_lookup
  on public.announcements (session_id, is_pinned desc, announcement_date desc, created_at desc);

drop trigger if exists trg_announcements_updated_at on public.announcements;
create trigger trg_announcements_updated_at
  before update on public.announcements
  for each row execute function public.set_updated_at();

alter table public.announcements enable row level security;
grant select on table public.announcements to anon, authenticated;
grant insert, update, delete on table public.announcements to authenticated;

drop policy if exists "announcements_public_read" on public.announcements;
create policy "announcements_public_read"
  on public.announcements for select
  to anon, authenticated
  using (true);

drop policy if exists "announcements_main_admin_insert" on public.announcements;
create policy "announcements_main_admin_insert"
  on public.announcements for insert
  to authenticated
  with check (private.is_main_admin());

drop policy if exists "announcements_main_admin_update" on public.announcements;
create policy "announcements_main_admin_update"
  on public.announcements for update
  to authenticated
  using (private.is_main_admin())
  with check (private.is_main_admin());

drop policy if exists "announcements_main_admin_delete" on public.announcements;
create policy "announcements_main_admin_delete"
  on public.announcements for delete
  to authenticated
  using (private.is_main_admin());

-- Allow 'announcements' in documents and pending_edits
alter table public.documents
  drop constraint if exists documents_entity_type_check;
alter table public.documents
  add constraint documents_entity_type_check
  check (entity_type in (
    'daily_updates', 'class_notes', 'assignments', 'syllabus_topics',
    'important_questions', 'exams', 'opportunities', 'announcements'
  ));

alter table public.pending_edits
  drop constraint if exists pending_edits_entity_type_check;
alter table public.pending_edits
  add constraint pending_edits_entity_type_check
  check (entity_type in (
    'daily_updates', 'class_notes', 'assignments', 'syllabus_topics',
    'important_questions', 'exams', 'opportunities', 'announcements'
  ));

alter table public.pending_edits
  drop constraint if exists pending_edits_scope_required_check;
alter table public.pending_edits
  add constraint pending_edits_scope_required_check
  check (
    entity_type in ('opportunities', 'announcements')
    or (semester_id is not null and subject_id is not null)
  );

alter table public.admin_scopes
  add column if not exists can_manage_announcements boolean not null default true;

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
              p_entity_type in ('opportunities', 'announcements')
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
              (p_entity_type = 'opportunities' and s.can_manage_opportunities) or
              (p_entity_type = 'announcements' and s.can_manage_announcements)
            )
        )
      )
  );
$$;
