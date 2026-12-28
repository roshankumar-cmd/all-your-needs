-- ============================================================================
-- Migration 028: Column-Level Anon Grants & Active-Admin RLS Hardening
-- Fixes audit items:
--   H9:  Prevent `anon` from reading internal admin UUIDs (`published_by`,
--        `approved_by`, `uploaded_by`) on public content & document tables.
--   H10: Require `private.is_active_admin()` on `pending_edits_select` and
--        `pending_edits_delete` so deactivated sub-admins lose read/delete
--        access to pending_edits immediately.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. H9: Restrict `anon` SELECT to explicit public columns (no admin UUIDs)
--    Note: `authenticated` retains full table SELECT for admin workflows.
-- ----------------------------------------------------------------------------

revoke select on table public.daily_updates from anon;
grant select (
  id, session_id, semester_id, branch_id, branch_ids, subject_id,
  update_date, unit_name, class_overview, homework_text, homework_due_date,
  highlights, sort_order, update_note, created_at, updated_at
) on table public.daily_updates to anon;

revoke select on table public.class_notes from anon;
grant select (
  id, session_id, semester_id, branch_id, branch_ids, subject_id,
  title, topic_date, summary, content_markdown, unit_number, unit_name,
  is_chapter_complete, chapter_status, sort_order, update_note,
  created_at, updated_at
) on table public.class_notes to anon;

revoke select on table public.assignments from anon;
grant select (
  id, session_id, semester_id, branch_id, branch_ids, subject_id,
  title, due_at, professor_instructions, how_to_make, submission_mode,
  max_marks, sort_order, update_note, created_at, updated_at
) on table public.assignments to anon;

revoke select on table public.syllabus_topics from anon;
grant select (
  id, session_id, semester_id, branch_id, branch_ids, subject_id,
  unit_number, unit_title, topic_title, notes, status, sort_order,
  update_note, created_at, updated_at
) on table public.syllabus_topics to anon;

revoke select on table public.important_questions from anon;
grant select (
  id, session_id, semester_id, branch_id, branch_ids, subject_id,
  unit_number, chapter_name, question_text, answer_hint, marks,
  is_professor_marked, professor_note, sort_order, update_note,
  created_at, updated_at
) on table public.important_questions to anon;

revoke select on table public.exams from anon;
grant select (
  id, session_id, semester_id, branch_id, branch_ids, subject_id,
  title, exam_type, exam_date, start_time, end_time, room,
  syllabus_scope, instructions, sort_order, update_note,
  created_at, updated_at
) on table public.exams to anon;

revoke select on table public.opportunities from anon;
grant select (
  id, session_id, semester_id, branch_id, branch_ids, title,
  opportunity_type, organizer, mode, location, prize_pool, team_size,
  registration_deadline, event_start_date, event_end_date, details,
  registration_url, external_links, sort_order, update_note,
  created_at, updated_at
) on table public.opportunities to anon;

revoke select on table public.announcements from anon;
grant select (
  id, session_id, semester_id, branch_id, branch_ids, title, body,
  priority, is_pinned, announcement_date, expires_on, action_label,
  action_url, sort_order, update_note, created_at, updated_at
) on table public.announcements to anon;

revoke select on table public.documents from anon;
grant select (
  id, entity_type, entity_id, bucket, storage_path, file_name,
  mime_type, size_bytes, created_at
) on table public.documents to anon;

-- ----------------------------------------------------------------------------
-- 2. H10: Enforce `private.is_active_admin()` on pending_edits SELECT & DELETE
-- ----------------------------------------------------------------------------

drop policy if exists "pending_edits_select" on public.pending_edits;
create policy "pending_edits_select"
  on public.pending_edits for select
  to authenticated
  using (
    (select private.is_main_admin())
    or (
      (select private.is_active_admin())
      and submitted_by = (select auth.uid())
    )
  );

drop policy if exists "pending_edits_delete" on public.pending_edits;
create policy "pending_edits_delete"
  on public.pending_edits for delete
  to authenticated
  using (
    (select private.is_main_admin())
    or (
      (select private.is_active_admin())
      and submitted_by = (select auth.uid())
      and status in ('draft', 'approved', 'rejected')
    )
  );
