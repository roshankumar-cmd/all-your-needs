-- ============================================================================
-- All Your Needs — Row Level Security Policies (002_rls.sql)
-- Guarantees:
--   1. Helper SECURITY DEFINER functions live in non-exposed `private` schema.
--   2. Public students can read ONLY approved live tables.
--   3. Only main_admin can write directly to live tables or manage structure/team.
--   4. Sub-admins can only draft/submit pending_edits matching their assigned scopes
--      and can never self-approve or touch live rows directly.
--   5. auth.uid() wrapped in (select auth.uid()) for initplan performance.
-- ============================================================================

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Helper Functions (in non-exposed `private` schema, locked search_path)
-- ----------------------------------------------------------------------------

create or replace function private.is_active_admin()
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
  );
$$;

create or replace function private.is_main_admin()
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
      and ap.role = 'main_admin'
      and ap.is_active = true
  );
$$;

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
            and (s.subject_id is null or s.subject_id = p_subject_id)
            and (
              (p_entity_type = 'daily_updates' and s.can_manage_daily) or
              (p_entity_type = 'class_notes' and s.can_manage_notes) or
              (p_entity_type = 'assignments' and s.can_manage_assignments) or
              (p_entity_type = 'syllabus_topics' and s.can_manage_syllabus) or
              (p_entity_type = 'important_questions' and s.can_manage_questions) or
              (p_entity_type = 'exams' and s.can_manage_exams)
            )
        )
      )
  );
$$;

revoke execute on all functions in schema private from public, anon;
grant execute on function private.is_active_admin() to authenticated, service_role;
grant execute on function private.is_main_admin() to authenticated, service_role;
grant execute on function private.can_submit_for_scope(text, uuid, uuid, uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Ensure Data API grants match our explicit RLS access model
-- ----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;

-- ----------------------------------------------------------------------------
-- Enable RLS on every table
-- ----------------------------------------------------------------------------

alter table public.branches enable row level security;
alter table public.semesters enable row level security;
alter table public.academic_sessions enable row level security;
alter table public.subjects enable row level security;
alter table public.subject_offerings enable row level security;
alter table public.admin_profiles enable row level security;
alter table public.admin_scopes enable row level security;
alter table public.daily_updates enable row level security;
alter table public.class_notes enable row level security;
alter table public.assignments enable row level security;
alter table public.syllabus_topics enable row level security;
alter table public.important_questions enable row level security;
alter table public.exams enable row level security;
alter table public.documents enable row level security;
alter table public.pending_edits enable row level security;
alter table public.audit_logs enable row level security;

-- ----------------------------------------------------------------------------
-- Structure & Live Content Tables: Public Read, Main Admin Write
-- (Avoid overlapping SELECT policies by keeping write policies command-specific)
-- ----------------------------------------------------------------------------

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'branches',
    'semesters',
    'academic_sessions',
    'subjects',
    'subject_offerings',
    'daily_updates',
    'class_notes',
    'assignments',
    'syllabus_topics',
    'important_questions',
    'exams',
    'documents'
  ]
  loop
    execute format('grant select on table public.%I to anon, authenticated', tbl);
    execute format('grant insert, update, delete on table public.%I to authenticated', tbl);

    execute format('drop policy if exists "%s_public_read" on public.%I', tbl, tbl);
    if tbl = 'documents' then
      execute format(
        'create policy "%s_public_read" on public.%I for select to anon, authenticated using (bucket = ''public-docs'')',
        tbl, tbl
      );
    else
      execute format(
        'create policy "%s_public_read" on public.%I for select to anon, authenticated using (true)',
        tbl, tbl
      );
    end if;

    execute format('drop policy if exists "%s_main_admin_insert" on public.%I', tbl, tbl);
    execute format(
      'create policy "%s_main_admin_insert" on public.%I for insert to authenticated with check (private.is_main_admin())',
      tbl, tbl
    );

    execute format('drop policy if exists "%s_main_admin_update" on public.%I', tbl, tbl);
    execute format(
      'create policy "%s_main_admin_update" on public.%I for update to authenticated using (private.is_main_admin()) with check (private.is_main_admin())',
      tbl, tbl
    );

    execute format('drop policy if exists "%s_main_admin_delete" on public.%I', tbl, tbl);
    execute format(
      'create policy "%s_main_admin_delete" on public.%I for delete to authenticated using (private.is_main_admin())',
      tbl, tbl
    );
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- admin_profiles: Own read, Main Admin full control (no anon access)
-- ----------------------------------------------------------------------------

revoke all on table public.admin_profiles from anon;
grant select, insert, update, delete on table public.admin_profiles to authenticated;

drop policy if exists "admin_profiles_select" on public.admin_profiles;
create policy "admin_profiles_select"
  on public.admin_profiles for select
  to authenticated
  using (user_id = (select auth.uid()) or private.is_main_admin());

drop policy if exists "admin_profiles_main_admin_write" on public.admin_profiles;
drop policy if exists "admin_profiles_main_admin_insert" on public.admin_profiles;
create policy "admin_profiles_main_admin_insert"
  on public.admin_profiles for insert
  to authenticated
  with check (private.is_main_admin());

drop policy if exists "admin_profiles_main_admin_update" on public.admin_profiles;
create policy "admin_profiles_main_admin_update"
  on public.admin_profiles for update
  to authenticated
  using (private.is_main_admin())
  with check (private.is_main_admin());

drop policy if exists "admin_profiles_main_admin_delete" on public.admin_profiles;
create policy "admin_profiles_main_admin_delete"
  on public.admin_profiles for delete
  to authenticated
  using (private.is_main_admin());

-- ----------------------------------------------------------------------------
-- admin_scopes: Own read, Main Admin full control (no anon access)
-- ----------------------------------------------------------------------------

revoke all on table public.admin_scopes from anon;
grant select, insert, update, delete on table public.admin_scopes to authenticated;

drop policy if exists "admin_scopes_select" on public.admin_scopes;
create policy "admin_scopes_select"
  on public.admin_scopes for select
  to authenticated
  using (user_id = (select auth.uid()) or private.is_main_admin());

drop policy if exists "admin_scopes_main_admin_write" on public.admin_scopes;
drop policy if exists "admin_scopes_main_admin_insert" on public.admin_scopes;
create policy "admin_scopes_main_admin_insert"
  on public.admin_scopes for insert
  to authenticated
  with check (private.is_main_admin());

drop policy if exists "admin_scopes_main_admin_update" on public.admin_scopes;
create policy "admin_scopes_main_admin_update"
  on public.admin_scopes for update
  to authenticated
  using (private.is_main_admin())
  with check (private.is_main_admin());

drop policy if exists "admin_scopes_main_admin_delete" on public.admin_scopes;
create policy "admin_scopes_main_admin_delete"
  on public.admin_scopes for delete
  to authenticated
  using (private.is_main_admin());

-- ----------------------------------------------------------------------------
-- pending_edits: Strict approval workflow isolation (no anon access)
-- ----------------------------------------------------------------------------

revoke all on table public.pending_edits from anon;
grant select, insert, update, delete on table public.pending_edits to authenticated;

drop policy if exists "pending_edits_select" on public.pending_edits;
create policy "pending_edits_select"
  on public.pending_edits for select
  to authenticated
  using (private.is_main_admin() or submitted_by = (select auth.uid()));

drop policy if exists "pending_edits_insert" on public.pending_edits;
create policy "pending_edits_insert"
  on public.pending_edits for insert
  to authenticated
  with check (
    private.is_active_admin()
    and submitted_by = (select auth.uid())
    and status in ('draft', 'pending')
    and reviewed_by is null
    and reviewed_at is null
    and private.can_submit_for_scope(entity_type, branch_id, semester_id, subject_id)
  );

-- Single consolidated UPDATE policy avoids multiple permissive policy warnings
drop policy if exists "pending_edits_update_sub_admin" on public.pending_edits;
drop policy if exists "pending_edits_update_main_admin" on public.pending_edits;
drop policy if exists "pending_edits_update" on public.pending_edits;
create policy "pending_edits_update"
  on public.pending_edits for update
  to authenticated
  using (
    private.is_main_admin()
    or (
      private.is_active_admin()
      and submitted_by = (select auth.uid())
      and status in ('draft', 'rejected')
    )
  )
  with check (
    private.is_main_admin()
    or (
      private.is_active_admin()
      and submitted_by = (select auth.uid())
      and status in ('draft', 'pending')
      and reviewed_by is null
      and reviewed_at is null
      and private.can_submit_for_scope(entity_type, branch_id, semester_id, subject_id)
    )
  );

drop policy if exists "pending_edits_delete" on public.pending_edits;
create policy "pending_edits_delete"
  on public.pending_edits for delete
  to authenticated
  using (
    private.is_main_admin()
    or (submitted_by = (select auth.uid()) and status = 'draft')
  );

-- ----------------------------------------------------------------------------
-- audit_logs: Main Admin read, Active Admin insert (no anon access)
-- ----------------------------------------------------------------------------

revoke all on table public.audit_logs from anon;
grant select, insert on table public.audit_logs to authenticated;

drop policy if exists "audit_logs_main_admin_select" on public.audit_logs;
create policy "audit_logs_main_admin_select"
  on public.audit_logs for select
  to authenticated
  using (private.is_main_admin());

drop policy if exists "audit_logs_admin_insert" on public.audit_logs;
create policy "audit_logs_admin_insert"
  on public.audit_logs for insert
  to authenticated
  with check (private.is_active_admin() and actor_id = (select auth.uid()));
