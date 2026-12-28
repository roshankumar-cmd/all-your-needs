-- ============================================================================
-- Migration 026: Phase 1 Data-Integrity & Security Hardening
--  1. (H2) Enforce pending_edits payload scope & target_id binding via trigger
--     so direct PostgREST inserts/updates cannot smuggle out-of-scope values
--     inside payload or point target_id at an out-of-scope live record.
--  2. (H3) Track processing_started_at on pending_edits for stale 'processing'
--     reclamation and operational visibility.
--  3. (H7) Add atomic SECURITY INVOKER RPC public.replace_admin_scopes so
--     switching to scoped access and replacing/updating admin_scopes execute
--     in a single transaction.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. (H3) Stale 'processing' timestamp tracking on pending_edits
-- ----------------------------------------------------------------------------
alter table public.pending_edits
  add column if not exists processing_started_at timestamptz;

create index if not exists idx_pending_edits_processing_started
  on public.pending_edits (processing_started_at)
  where status = 'processing';

create or replace function private.sync_pending_edit_processing_timestamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'processing' and (tg_op = 'INSERT' or old.status is distinct from 'processing') then
    new.processing_started_at := now();
  elsif new.status <> 'processing' then
    new.processing_started_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_pending_edits_processing_ts on public.pending_edits;
create trigger trg_pending_edits_processing_ts
  before insert or update of status on public.pending_edits
  for each row
  execute function private.sync_pending_edit_processing_timestamp();

-- ----------------------------------------------------------------------------
-- 2. (H2) Enforce pending_edits payload scope & target_id binding at DB layer
-- ----------------------------------------------------------------------------
create or replace function private.normalize_branch_scope(
  p_branch_ids uuid[],
  p_branch_id uuid
)
returns uuid[]
language sql
immutable
set search_path = ''
as $$
  select case
    when p_branch_ids is not null and cardinality(p_branch_ids) > 0 then
      (select array_agg(distinct b order by b) from unnest(p_branch_ids) as b where b is not null)
    when p_branch_id is not null then
      array[p_branch_id]
    else
      null
  end;
$$;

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
  v_should_check_target boolean;
begin
  v_is_subject_scoped := new.entity_type not in ('opportunities', 'announcements');
  v_col_branches := private.normalize_branch_scope(new.branch_ids, new.branch_id);

  -- Canonicalize branch_id / branch_ids columns on the row itself
  new.branch_ids := v_col_branches;
  new.branch_id := case when v_col_branches is not null then v_col_branches[1] else null end;

  -- Bind payload scope fields to validated denormalized columns for create/update
  if new.action in ('create', 'update') then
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

drop trigger if exists trg_pending_edits_enforce_scope_binding on public.pending_edits;
create trigger trg_pending_edits_enforce_scope_binding
  before insert or update on public.pending_edits
  for each row
  execute function private.enforce_pending_edit_scope_binding();

-- ----------------------------------------------------------------------------
-- 3. (H7) Atomic Sub-Admin Scope Replacement / Upsert RPC (SECURITY INVOKER)
-- ----------------------------------------------------------------------------
create or replace function public.replace_admin_scopes(
  p_user_id uuid,
  p_switch_to_scoped boolean default false,
  p_replace_existing boolean default false,
  p_scopes jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_target_role text;
  v_target_all_access boolean;
  v_switched boolean := false;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_item jsonb;
  v_existing_id uuid;
  v_branch_id uuid;
  v_semester_id uuid;
  v_subject_id uuid;
begin
  if not (select private.is_main_admin()) then
    raise exception 'Only Main Admin can manage admin scopes.'
      using errcode = '42501';
  end if;

  select role, has_all_access
  into v_target_role, v_target_all_access
  from public.admin_profiles
  where user_id = p_user_id;

  if not found or v_target_role <> 'sub_admin' then
    raise exception 'Target user is not a sub-admin.'
      using errcode = 'P0002';
  end if;

  if jsonb_typeof(coalesce(p_scopes, '[]'::jsonb)) <> 'array' then
    raise exception 'p_scopes must be a JSON array.'
      using errcode = '22023';
  end if;

  if jsonb_array_length(coalesce(p_scopes, '[]'::jsonb)) > 50 then
    raise exception 'Cannot assign more than 50 scope rules at once.'
      using errcode = '22023';
  end if;

  if p_switch_to_scoped and v_target_all_access then
    update public.admin_profiles
    set has_all_access = false
    where user_id = p_user_id and role = 'sub_admin';
    v_switched := true;
  end if;

  if p_replace_existing then
    delete from public.admin_scopes
    where user_id = p_user_id;
  end if;

  for v_item in
    select value from jsonb_array_elements(coalesce(p_scopes, '[]'::jsonb))
  loop
    v_branch_id := nullif(trim(coalesce(v_item ->> 'branch_id', '')), '')::uuid;
    v_semester_id := nullif(trim(coalesce(v_item ->> 'semester_id', '')), '')::uuid;
    v_subject_id := nullif(trim(coalesce(v_item ->> 'subject_id', '')), '')::uuid;

    if not p_replace_existing then
      select id
      into v_existing_id
      from public.admin_scopes
      where user_id = p_user_id
        and branch_id is not distinct from v_branch_id
        and semester_id is not distinct from v_semester_id
        and subject_id is not distinct from v_subject_id
      limit 1;
    else
      v_existing_id := null;
    end if;

    if v_existing_id is not null then
      update public.admin_scopes
      set
        can_manage_daily = coalesce((v_item ->> 'can_manage_daily')::boolean, false),
        can_manage_notes = coalesce((v_item ->> 'can_manage_notes')::boolean, false),
        can_manage_assignments = coalesce((v_item ->> 'can_manage_assignments')::boolean, false),
        can_manage_syllabus = coalesce((v_item ->> 'can_manage_syllabus')::boolean, false),
        can_manage_questions = coalesce((v_item ->> 'can_manage_questions')::boolean, false),
        can_manage_exams = coalesce((v_item ->> 'can_manage_exams')::boolean, false),
        can_manage_opportunities = coalesce((v_item ->> 'can_manage_opportunities')::boolean, false),
        can_manage_announcements = coalesce((v_item ->> 'can_manage_announcements')::boolean, false)
      where id = v_existing_id;
      v_updated := v_updated + 1;
    else
      insert into public.admin_scopes (
        user_id,
        branch_id,
        semester_id,
        subject_id,
        can_manage_daily,
        can_manage_notes,
        can_manage_assignments,
        can_manage_syllabus,
        can_manage_questions,
        can_manage_exams,
        can_manage_opportunities,
        can_manage_announcements
      ) values (
        p_user_id,
        v_branch_id,
        v_semester_id,
        v_subject_id,
        coalesce((v_item ->> 'can_manage_daily')::boolean, false),
        coalesce((v_item ->> 'can_manage_notes')::boolean, false),
        coalesce((v_item ->> 'can_manage_assignments')::boolean, false),
        coalesce((v_item ->> 'can_manage_syllabus')::boolean, false),
        coalesce((v_item ->> 'can_manage_questions')::boolean, false),
        coalesce((v_item ->> 'can_manage_exams')::boolean, false),
        coalesce((v_item ->> 'can_manage_opportunities')::boolean, false),
        coalesce((v_item ->> 'can_manage_announcements')::boolean, false)
      );
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'inserted', v_inserted,
    'updated', v_updated,
    'switched', v_switched
  );
end;
$$;

revoke all on function public.replace_admin_scopes(uuid, boolean, boolean, jsonb) from public, anon;
grant execute on function public.replace_admin_scopes(uuid, boolean, boolean, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. (VF-1) Revoke Active Refresh Sessions for a Sub-Admin (service_role only)
-- ----------------------------------------------------------------------------
create or replace function public.revoke_user_sessions(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    raise exception 'p_user_id is required.' using errcode = '22023';
  end if;

  delete from auth.refresh_tokens where user_id = p_user_id::text;
  delete from auth.sessions where user_id = p_user_id;
end;
$$;

revoke all on function public.revoke_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.revoke_user_sessions(uuid) to service_role;
