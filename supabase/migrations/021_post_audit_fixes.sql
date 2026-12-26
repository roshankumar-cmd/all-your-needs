-- ============================================================================
-- Migration 021: Post-Audit Hardening Fixes
--  1. Switch set_current_academic_session & reorder_content_items to
--     SECURITY INVOKER (clears Supabase linter 0029 warnings; Main Admin RLS
--     already permits UPDATE on these tables).
--  2. Add p_offset parameter to reorder_content_items so Page 2+ reordering
--     never collides with Page 1 sort_order values.
--  3. Align composite sort_order indexes with NULLS FIRST query ordering.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Atomic Academic Session Switch (SECURITY INVOKER)
-- ----------------------------------------------------------------------------
create or replace function public.set_current_academic_session(p_session_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not (select private.is_main_admin()) then
    raise exception 'Only Main Admin can switch the current academic session.'
      using errcode = '42501';
  end if;

  if not exists (select 1 from public.academic_sessions where id = p_session_id) then
    raise exception 'Academic session not found.'
      using errcode = 'P0002';
  end if;

  update public.academic_sessions
    set is_current = false
    where is_current = true and id <> p_session_id;

  update public.academic_sessions
    set is_current = true
    where id = p_session_id;
end;
$$;

revoke all on function public.set_current_academic_session(uuid) from public;
grant execute on function public.set_current_academic_session(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Batch Content Reordering RPC with Page Offset (SECURITY INVOKER)
-- ----------------------------------------------------------------------------
drop function if exists public.reorder_content_items(text, uuid[]);

create or replace function public.reorder_content_items(
  p_entity_type text,
  p_ordered_ids uuid[],
  p_offset integer default 0
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_updated integer := 0;
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not (select private.is_main_admin()) then
    raise exception 'Only Main Admin can reorder items.'
      using errcode = '42501';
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
    raise exception 'Unsupported entity type for reordering: %', p_entity_type
      using errcode = '22023';
  end if;

  if p_ordered_ids is null or array_length(p_ordered_ids, 1) is null then
    return 0;
  end if;

  execute format(
    'update public.%I as t
     set sort_order = v.new_order
     from (
       select u.id, ($2 + u.ord - 1)::integer as new_order
       from unnest($1) with ordinality as u(id, ord)
     ) as v
     where t.id = v.id',
    p_entity_type
  ) using p_ordered_ids, v_offset;

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;

revoke all on function public.reorder_content_items(text, uuid[], integer) from public;
grant execute on function public.reorder_content_items(text, uuid[], integer) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Align Composite sort_order Indexes With NULLS FIRST Query Ordering
-- ----------------------------------------------------------------------------
drop index if exists public.idx_daily_updates_sort;
drop index if exists public.idx_class_notes_sort;
drop index if exists public.idx_assignments_sort;
drop index if exists public.idx_important_questions_sort;
drop index if exists public.idx_exams_sort;
drop index if exists public.idx_opportunities_sort;
drop index if exists public.idx_announcements_sort;

create index idx_daily_updates_sort
  on public.daily_updates (session_id, semester_id, sort_order asc nulls first, update_date desc, created_at desc);

create index idx_class_notes_sort
  on public.class_notes (session_id, semester_id, sort_order asc nulls first, topic_date desc, created_at desc);

create index idx_assignments_sort
  on public.assignments (session_id, semester_id, sort_order asc nulls first, created_at desc);

create index idx_important_questions_sort
  on public.important_questions (session_id, semester_id, sort_order asc nulls first, created_at desc);

create index idx_exams_sort
  on public.exams (session_id, semester_id, sort_order asc nulls first, exam_date asc);

create index idx_opportunities_sort
  on public.opportunities (session_id, sort_order asc nulls first, registration_deadline asc nulls last);

create index idx_announcements_sort
  on public.announcements (session_id, is_pinned desc, sort_order asc nulls first, announcement_date desc, created_at desc);
