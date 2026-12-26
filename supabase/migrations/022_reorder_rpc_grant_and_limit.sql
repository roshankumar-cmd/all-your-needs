-- ============================================================================
-- Migration 022: Tighter Grants & Cardinality Guard on reorder_content_items
--  1. Restore cardinality(p_ordered_ids) > 200 guard in reorder_content_items.
--  2. Explicitly revoke EXECUTE from both PUBLIC and anon on
--     reorder_content_items and set_current_academic_session.
-- ============================================================================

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

  if cardinality(p_ordered_ids) > 200 then
    raise exception 'Cannot reorder more than 200 items at once.'
      using errcode = '22023';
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

revoke all on function public.reorder_content_items(text, uuid[], integer) from public, anon;
grant execute on function public.reorder_content_items(text, uuid[], integer) to authenticated;

revoke all on function public.set_current_academic_session(uuid) from public, anon;
grant execute on function public.set_current_academic_session(uuid) to authenticated;
