-- ============================================================================
-- All Your Needs — Sub-Admin Submission Cleanup (015_allow_subadmin_delete_reviewed_submissions.sql)
-- Allows admins/sub-admins to delete their own reviewed (approved/rejected)
-- and draft rows from public.pending_edits so My Submissions stays clean.
-- Deleting a pending_edits history row never affects live published content
-- or audit_logs. Pending items awaiting Main Admin review remain protected.
-- ============================================================================

drop policy if exists "pending_edits_delete" on public.pending_edits;
create policy "pending_edits_delete"
  on public.pending_edits for delete
  to authenticated
  using (
    (select private.is_main_admin())
    or (
      submitted_by = (select auth.uid())
      and status in ('draft', 'approved', 'rejected')
    )
  );
