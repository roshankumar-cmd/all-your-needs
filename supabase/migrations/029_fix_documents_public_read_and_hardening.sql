-- ============================================================================
-- All Your Needs — Forward Hardening Migration (029_fix_documents_public_read_and_hardening.sql)
--
-- Fixes applied forward for live databases:
--   1. (H1) Restrict public.documents_public_read policy to bucket = 'public-docs'
--      so anon/authenticated cannot read metadata of pending-docs rows.
--   2. (H2) Add manual_review_required flag on public.pending_edits so failed
--      rollbacks or unrolled-back finalize failures are never auto-reclaimed
--      by the 5-minute stale-processing reclaim query.
--   3. (L27) Canonicalize pending_edits.branch_id to null when multiple branches
--      are selected, matching live table invariants.
--   4. (L28) Rename legacy policy "site_settings_main_delete" to
--      "site_settings_main_admin_delete" on public.site_settings.
-- ============================================================================

-- 1. (H1) Restrict documents_public_read to public-docs only
drop policy if exists "documents_public_read" on public.documents;
create policy "documents_public_read"
  on public.documents for select
  to anon, authenticated
  using (bucket = 'public-docs');

-- 2. (L28) Normalize site_settings delete policy name
drop policy if exists "site_settings_main_delete" on public.site_settings;
drop policy if exists "site_settings_main_admin_delete" on public.site_settings;
create policy "site_settings_main_admin_delete"
  on public.site_settings for delete
  to authenticated
  using ((select private.is_main_admin()));

-- 3. (H2) Prevent stale reclaim of pending_edits rows that require manual review
alter table public.pending_edits
  add column if not exists manual_review_required boolean not null default false;

-- 4. (L27) Align pending_edits.branch_id canonicalization with live tables
create or replace function private.enforce_pending_edit_scope_binding()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_is_subject_scoped boolean;
  v_col_branches uuid[];
  v_payload_session uuid;
  v_payload_semester uuid;
  v_payload_subject uuid;
  v_payload_branch_id uuid;
  v_payload_branch_ids uuid[];
  v_payload_branches uuid[];
  v_live_session uuid;
  v_live_semester uuid;
  v_live_subject uuid;
  v_live_branch_id uuid;
  v_live_branch_ids uuid[];
  v_live_branches uuid[];
  v_live_found boolean;
  v_should_check_payload boolean;
  v_should_check_target boolean;
begin
  v_is_subject_scoped := new.entity_type not in ('opportunities', 'announcements');
  v_col_branches := private.normalize_branch_scope(new.branch_ids, new.branch_id);

  -- Canonicalize branch_id / branch_ids columns on the row itself:
  -- set branch_id only when exactly 1 branch is selected; otherwise null.
  new.branch_ids := v_col_branches;
  new.branch_id := case
    when v_col_branches is not null and cardinality(v_col_branches) = 1
      then v_col_branches[1]
    else null
  end;

  -- Bind payload scope fields on INSERT or whenever payload/scope/action/entity changes
  -- (status-only transitions such as rejecting legacy drifted rows are allowed)
  v_should_check_payload :=
    new.action in ('create', 'update')
    and (
      tg_op = 'INSERT'
      or old.payload is distinct from new.payload
      or old.entity_type is distinct from new.entity_type
      or old.action is distinct from new.action
      or old.session_id is distinct from new.session_id
      or old.semester_id is distinct from new.semester_id
      or old.subject_id is distinct from new.subject_id
      or old.branch_ids is distinct from new.branch_ids
      or old.branch_id is distinct from new.branch_id
    );

  if v_should_check_payload then
    begin
      v_payload_session := nullif(trim(coalesce(new.payload ->> 'session_id', '')), '')::uuid;
      v_payload_semester := nullif(trim(coalesce(new.payload ->> 'semester_id', '')), '')::uuid;
      v_payload_subject := nullif(trim(coalesce(new.payload ->> 'subject_id', '')), '')::uuid;
      v_payload_branch_id := nullif(trim(coalesce(new.payload ->> 'branch_id', '')), '')::uuid;

      if jsonb_typeof(new.payload -> 'branch_ids') = 'array' then
        select array_agg(elem::uuid)
        into v_payload_branch_ids
        from jsonb_array_elements_text(new.payload -> 'branch_ids') as elem
        where nullif(trim(elem), '') is not null;
      else
        v_payload_branch_ids := null;
      end if;
    exception when invalid_text_representation then
      raise exception 'Invalid UUID inside pending_edits.payload scope fields.'
        using errcode = '22P02';
    end;

    v_payload_branches := private.normalize_branch_scope(v_payload_branch_ids, v_payload_branch_id);

    if v_payload_session is distinct from new.session_id
       or v_payload_semester is distinct from new.semester_id
       or (v_is_subject_scoped and v_payload_subject is distinct from new.subject_id)
       or v_payload_branches is distinct from v_col_branches then
      raise exception 'pending_edits.payload scope must match validated queue scope columns.'
        using errcode = '42501';
    end if;
  end if;

  -- Bind target_id to an existing live row within the same scope on insert or scope/target edits
  v_should_check_target :=
    new.action in ('update', 'delete')
    and new.target_id is not null
    and (
      tg_op = 'INSERT'
      or old.target_id is distinct from new.target_id
      or old.entity_type is distinct from new.entity_type
      or old.session_id is distinct from new.session_id
      or old.semester_id is distinct from new.semester_id
      or old.subject_id is distinct from new.subject_id
      or old.branch_ids is distinct from new.branch_ids
      or old.branch_id is distinct from new.branch_id
    );

  if v_should_check_target then
    if new.entity_type not in (
      'daily_updates',
      'class_notes',
      'assignments',
      'syllabus_topics',
      'important_questions',
      'exams',
      'opportunities',
      'announcements'
    ) then
      raise exception 'Unsupported entity_type in pending_edits: %', new.entity_type
        using errcode = '22023';
    end if;

    if v_is_subject_scoped then
      execute format(
        'select true, session_id, semester_id, subject_id, branch_id, branch_ids
         from public.%I
         where id = $1',
        new.entity_type
      )
      into v_live_found, v_live_session, v_live_semester, v_live_subject, v_live_branch_id, v_live_branch_ids
      using new.target_id;
    else
      execute format(
        'select true, session_id, semester_id, null::uuid, branch_id, branch_ids
         from public.%I
         where id = $1',
        new.entity_type
      )
      into v_live_found, v_live_session, v_live_semester, v_live_subject, v_live_branch_id, v_live_branch_ids
      using new.target_id;
    end if;

    if not coalesce(v_live_found, false) then
      raise exception 'pending_edits.target_id does not reference an existing % row.', new.entity_type
        using errcode = '23503';
    end if;

    v_live_branches := private.normalize_branch_scope(v_live_branch_ids, v_live_branch_id);

    if v_live_session is distinct from new.session_id
       or v_live_semester is distinct from new.semester_id
       or (v_is_subject_scoped and v_live_subject is distinct from new.subject_id)
       or v_live_branches is distinct from v_col_branches then
      raise exception 'pending_edits.target_id scope does not match validated queue scope columns.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;
