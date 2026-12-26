-- ============================================================================
-- Migration 020: Security Hardening, Minimal Grants, Initplan RLS, RPCs & Indexes
-- ============================================================================

-- 1. Revoke anon INSERT on contact_messages (inserts go through server action)
drop policy if exists "contact_messages_public_insert" on public.contact_messages;
revoke insert on table public.contact_messages from anon, authenticated;

-- 2. Revoke authenticated INSERT on audit_logs (writes go through Service Role)
drop policy if exists "audit_logs_admin_insert" on public.audit_logs;
revoke insert on table public.audit_logs from authenticated;

-- 3. Tighten private.* helper search_path = '' with fully qualified identifiers
create or replace function private.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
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
set search_path = ''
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
set search_path = ''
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
set search_path = ''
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

revoke execute on all functions in schema private from public, anon;
grant execute on function private.is_active_admin() to authenticated, service_role;
grant execute on function private.is_main_admin() to authenticated, service_role;
grant execute on function private.can_submit_for_scope(text, uuid, uuid, uuid) to authenticated, service_role;
grant execute on function private.can_submit_for_branches(text, uuid[], uuid, uuid) to authenticated, service_role;

-- 4. Minimal table grants & initplan-wrapped (select private.*) RLS policies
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
    'opportunities',
    'announcements',
    'documents'
  ]
  loop
    execute format('revoke all on table public.%I from anon, authenticated', tbl);
    execute format('grant select on table public.%I to anon, authenticated', tbl);
    execute format('grant insert, update, delete on table public.%I to authenticated', tbl);

    execute format('drop policy if exists "%s_main_admin_insert" on public.%I', tbl, tbl);
    execute format(
      'create policy "%s_main_admin_insert" on public.%I for insert to authenticated with check ((select private.is_main_admin()))',
      tbl, tbl
    );

    execute format('drop policy if exists "%s_main_admin_update" on public.%I', tbl, tbl);
    execute format(
      'create policy "%s_main_admin_update" on public.%I for update to authenticated using ((select private.is_main_admin())) with check ((select private.is_main_admin()))',
      tbl, tbl
    );

    execute format('drop policy if exists "%s_main_admin_delete" on public.%I', tbl, tbl);
    execute format(
      'create policy "%s_main_admin_delete" on public.%I for delete to authenticated using ((select private.is_main_admin()))',
      tbl, tbl
    );
  end loop;
end $$;

-- admin_profiles initplan RLS
revoke all on table public.admin_profiles from anon, authenticated;
grant select, insert, update, delete on table public.admin_profiles to authenticated;

drop policy if exists "admin_profiles_select" on public.admin_profiles;
create policy "admin_profiles_select"
  on public.admin_profiles for select
  to authenticated
  using (user_id = (select auth.uid()) or (select private.is_main_admin()));

drop policy if exists "admin_profiles_main_admin_insert" on public.admin_profiles;
create policy "admin_profiles_main_admin_insert"
  on public.admin_profiles for insert
  to authenticated
  with check ((select private.is_main_admin()));

drop policy if exists "admin_profiles_main_admin_update" on public.admin_profiles;
create policy "admin_profiles_main_admin_update"
  on public.admin_profiles for update
  to authenticated
  using ((select private.is_main_admin()))
  with check ((select private.is_main_admin()));

drop policy if exists "admin_profiles_main_admin_delete" on public.admin_profiles;
create policy "admin_profiles_main_admin_delete"
  on public.admin_profiles for delete
  to authenticated
  using ((select private.is_main_admin()));

-- admin_scopes initplan RLS
revoke all on table public.admin_scopes from anon, authenticated;
grant select, insert, update, delete on table public.admin_scopes to authenticated;

drop policy if exists "admin_scopes_select" on public.admin_scopes;
create policy "admin_scopes_select"
  on public.admin_scopes for select
  to authenticated
  using (user_id = (select auth.uid()) or (select private.is_main_admin()));

drop policy if exists "admin_scopes_main_admin_insert" on public.admin_scopes;
create policy "admin_scopes_main_admin_insert"
  on public.admin_scopes for insert
  to authenticated
  with check ((select private.is_main_admin()));

drop policy if exists "admin_scopes_main_admin_update" on public.admin_scopes;
create policy "admin_scopes_main_admin_update"
  on public.admin_scopes for update
  to authenticated
  using ((select private.is_main_admin()))
  with check ((select private.is_main_admin()));

drop policy if exists "admin_scopes_main_admin_delete" on public.admin_scopes;
create policy "admin_scopes_main_admin_delete"
  on public.admin_scopes for delete
  to authenticated
  using ((select private.is_main_admin()));

-- pending_edits initplan RLS + allow 'processing' status for atomic approvals
revoke all on table public.pending_edits from anon, authenticated;
grant select, insert, update, delete on table public.pending_edits to authenticated;

do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.pending_edits'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%status%';
  if c_name is not null then
    execute format('alter table public.pending_edits drop constraint %I', c_name);
  end if;
end $$;

alter table public.pending_edits
  add constraint pending_edits_status_check
  check (status in ('draft', 'pending', 'processing', 'approved', 'rejected'));

drop policy if exists "pending_edits_select" on public.pending_edits;
create policy "pending_edits_select"
  on public.pending_edits for select
  to authenticated
  using ((select private.is_main_admin()) or submitted_by = (select auth.uid()));

drop policy if exists "pending_edits_insert" on public.pending_edits;
create policy "pending_edits_insert"
  on public.pending_edits for insert
  to authenticated
  with check (
    (select private.is_active_admin())
    and submitted_by = (select auth.uid())
    and status in ('draft', 'pending')
    and reviewed_by is null
    and reviewed_at is null
    and (select private.can_submit_for_branches(entity_type, branch_ids, semester_id, subject_id))
  );

drop policy if exists "pending_edits_update" on public.pending_edits;
create policy "pending_edits_update"
  on public.pending_edits for update
  to authenticated
  using (
    (select private.is_main_admin())
    or (
      (select private.is_active_admin())
      and submitted_by = (select auth.uid())
      and status in ('draft', 'rejected')
    )
  )
  with check (
    (select private.is_main_admin())
    or (
      (select private.is_active_admin())
      and submitted_by = (select auth.uid())
      and status in ('draft', 'pending')
      and reviewed_by is null
      and reviewed_at is null
      and (select private.can_submit_for_branches(entity_type, branch_ids, semester_id, subject_id))
    )
  );

drop policy if exists "pending_edits_delete" on public.pending_edits;
create policy "pending_edits_delete"
  on public.pending_edits for delete
  to authenticated
  using (
    (select private.is_main_admin())
    or (submitted_by = (select auth.uid()) and status in ('draft', 'approved', 'rejected'))
  );

-- audit_logs: Main Admin SELECT only (no anon, no authenticated INSERT)
revoke all on table public.audit_logs from anon, authenticated;
grant select on table public.audit_logs to authenticated;

drop policy if exists "audit_logs_main_admin_select" on public.audit_logs;
create policy "audit_logs_main_admin_select"
  on public.audit_logs for select
  to authenticated
  using ((select private.is_main_admin()));

-- storage.objects initplan RLS (keep public_docs_read free of private.*)
drop policy if exists "public_docs_main_admin_insert" on storage.objects;
create policy "public_docs_main_admin_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'public-docs' and (select private.is_main_admin()));

drop policy if exists "public_docs_main_admin_update" on storage.objects;
create policy "public_docs_main_admin_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'public-docs' and (select private.is_main_admin()))
  with check (bucket_id = 'public-docs' and (select private.is_main_admin()));

drop policy if exists "public_docs_main_admin_delete" on storage.objects;
create policy "public_docs_main_admin_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'public-docs' and (select private.is_main_admin()));

drop policy if exists "pending_docs_select" on storage.objects;
create policy "pending_docs_select"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'pending-docs'
    and (
      (select private.is_main_admin())
      or ((select private.is_active_admin()) and (storage.foldername(name))[1] = (select auth.uid())::text)
    )
  );

drop policy if exists "pending_docs_insert" on storage.objects;
create policy "pending_docs_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'pending-docs'
    and (select private.is_active_admin())
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "pending_docs_delete" on storage.objects;
create policy "pending_docs_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'pending-docs'
    and (
      (select private.is_main_admin())
      or ((select private.is_active_admin()) and (storage.foldername(name))[1] = (select auth.uid())::text)
    )
  );

-- 5. Transactional RPCs (Session switching + Single-query Tile Reordering)
create unique index if not exists idx_academic_sessions_single_current
  on public.academic_sessions (is_current)
  where is_current = true;

create or replace function public.set_current_academic_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_main_admin()) then
    raise exception 'Forbidden: main admin required';
  end if;

  if not exists (select 1 from public.academic_sessions where id = p_session_id) then
    raise exception 'Academic session not found';
  end if;

  update public.academic_sessions
    set is_current = false
    where is_current = true and id <> p_session_id;

  update public.academic_sessions
    set is_current = true
    where id = p_session_id;
end;
$$;

revoke execute on function public.set_current_academic_session(uuid) from public, anon;
grant execute on function public.set_current_academic_session(uuid) to authenticated, service_role;

create or replace function public.reorder_content_items(
  p_entity_type text,
  p_ordered_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_main_admin()) then
    raise exception 'Forbidden: main admin required';
  end if;

  if p_entity_type not in (
    'daily_updates',
    'class_notes',
    'assignments',
    'important_questions',
    'exams',
    'opportunities',
    'announcements'
  ) then
    raise exception 'Invalid entity type for reordering';
  end if;

  if p_ordered_ids is null or cardinality(p_ordered_ids) = 0 or cardinality(p_ordered_ids) > 200 then
    raise exception 'Invalid ordered IDs payload';
  end if;

  execute format(
    'update public.%I as t
     set sort_order = (u.ord - 1)::integer
     from unnest($1) with ordinality as u(id, ord)
     where t.id = u.id',
    p_entity_type
  ) using p_ordered_ids;
end;
$$;

revoke execute on function public.reorder_content_items(text, uuid[]) from public, anon;
grant execute on function public.reorder_content_items(text, uuid[]) to authenticated, service_role;

-- 6. Missing Composite Indexes & CHECK Constraints
create index if not exists idx_daily_updates_sort
  on public.daily_updates (session_id, semester_id, sort_order, created_at desc);
create index if not exists idx_class_notes_sort
  on public.class_notes (session_id, semester_id, sort_order, created_at desc);
create index if not exists idx_assignments_sort
  on public.assignments (session_id, semester_id, sort_order, created_at desc);
create index if not exists idx_important_questions_sort
  on public.important_questions (session_id, semester_id, sort_order, created_at desc);
create index if not exists idx_exams_sort
  on public.exams (session_id, semester_id, sort_order, created_at desc);
create index if not exists idx_opportunities_sort
  on public.opportunities (session_id, sort_order, created_at desc);
create index if not exists idx_announcements_sort
  on public.announcements (session_id, sort_order, created_at desc);
create index if not exists idx_pending_edits_status_created
  on public.pending_edits (status, created_at asc);
create index if not exists idx_pending_edits_submitted_by
  on public.pending_edits (submitted_by, updated_at desc);

alter table public.documents
  drop constraint if exists documents_bucket_check;
alter table public.documents
  add constraint documents_bucket_check
  check (bucket in ('public-docs', 'pending-docs'));

alter table public.class_notes
  drop constraint if exists class_notes_chapter_complete_check;
alter table public.class_notes
  add constraint class_notes_chapter_complete_check
  check (not is_chapter_complete or chapter_status in ('ongoing', 'completed'));

alter table public.site_settings
  drop constraint if exists site_settings_support_qr_path_check;
alter table public.site_settings
  add constraint site_settings_support_qr_path_check
  check (
    support_qr_path is null
    or support_qr_path = ''
    or (support_qr_path like 'site/support/%' and support_qr_path not like '%..%')
  );
