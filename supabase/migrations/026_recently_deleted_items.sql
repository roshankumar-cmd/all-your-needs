-- ============================================================================
-- Migration 026: Recently Deleted (Trash / Recovery) Archive for Admin Panel
-- ============================================================================
-- Stores snapshots of deleted content entries and removed PDF/image attachments
-- so Main Admins can recover items or permanently delete them (and their
-- underlying Storage files) from the Recently Deleted tab.

create table if not exists public.deleted_items (
  id uuid primary key default gen_random_uuid(),
  item_kind text not null check (item_kind in ('content', 'document')),
  entity_type text not null check (
    entity_type in (
      'daily_updates',
      'class_notes',
      'assignments',
      'syllabus_topics',
      'important_questions',
      'exams',
      'opportunities',
      'announcements'
    )
  ),
  original_id uuid not null,
  title text not null,
  subtitle text,
  session_id uuid,
  semester_id uuid,
  branch_id uuid,
  branch_ids uuid[],
  subject_id uuid,
  record_data jsonb not null default '{}'::jsonb,
  documents_data jsonb not null default '[]'::jsonb,
  deleted_by uuid references auth.users(id) on delete set null,
  deleted_by_email text,
  deleted_at timestamptz not null default now()
);

create index if not exists idx_deleted_items_deleted_at
  on public.deleted_items (deleted_at desc);

create index if not exists idx_deleted_items_entity_deleted_at
  on public.deleted_items (entity_type, deleted_at desc);

alter table public.deleted_items enable row level security;

revoke all on table public.deleted_items from anon;
grant select, insert, update, delete on table public.deleted_items to authenticated;

drop policy if exists "deleted_items_main_admin_all" on public.deleted_items;
create policy "deleted_items_main_admin_all"
  on public.deleted_items
  for all
  to authenticated
  using ((select private.is_main_admin()))
  with check ((select private.is_main_admin()));
