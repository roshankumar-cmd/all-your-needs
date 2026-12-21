-- ============================================================================
-- Multi-Branch Free Selection (009_multi_branch_selection.sql)
-- Allows picking any 1, 2, 3, or all branches (CSE, IT, ECE, MECH) on every
-- content item and pending edit.
--   branch_ids IS NULL          -> Shared across ALL branches
--   branch_ids = '{uuid1,uuid2}' -> Visible ONLY to the selected branches
-- ============================================================================

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'daily_updates',
    'class_notes',
    'assignments',
    'syllabus_topics',
    'important_questions',
    'exams',
    'opportunities',
    'announcements',
    'pending_edits'
  ]
  loop
    execute format('alter table public.%I add column if not exists branch_ids uuid[]', tbl);

    execute format(
      'update public.%I set branch_ids = case when branch_id is null then null else array[branch_id] end where branch_ids is null and branch_id is not null',
      tbl
    );

    execute format('alter table public.%I drop constraint if exists %I', tbl, tbl || '_branch_ids_nonempty_check');
    execute format(
      'alter table public.%I add constraint %I check (branch_ids is null or cardinality(branch_ids) > 0)',
      tbl, tbl || '_branch_ids_nonempty_check'
    );

    execute format(
      'create index if not exists %I on public.%I using gin (branch_ids)',
      'idx_' || tbl || '_branch_ids', tbl
    );
  end loop;
end $$;

-- Scope helper supporting multi-branch arrays without allowing privilege escalation:
-- Every requested branch must be permitted by at least one matching scope rule.
create or replace function private.can_submit_for_branches(
  p_entity_type text,
  p_branch_ids uuid[],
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
        or (
          p_branch_ids is null
          and private.can_submit_for_scope(p_entity_type, null, p_semester_id, p_subject_id)
        )
        or (
          p_branch_ids is not null
          and not exists (
            select 1
            from unnest(p_branch_ids) as req_branch_id
            where not private.can_submit_for_scope(p_entity_type, req_branch_id, p_semester_id, p_subject_id)
          )
        )
      )
  );
$$;

revoke execute on function private.can_submit_for_branches(text, uuid[], uuid, uuid) from public, anon;
grant execute on function private.can_submit_for_branches(text, uuid[], uuid, uuid) to authenticated, service_role;

-- Update pending_edits RLS to validate branch_ids array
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
    and private.can_submit_for_branches(entity_type, branch_ids, semester_id, subject_id)
  );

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
      and private.can_submit_for_branches(entity_type, branch_ids, semester_id, subject_id)
    )
  );
