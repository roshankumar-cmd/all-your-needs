-- ============================================================================
-- Migration 029: Custom Targeted Notifications (Bell + Future Web Push)
-- ============================================================================
-- Stores 100% manual, admin-authored notifications with branch & semester
-- audience targeting. Powers the homepage Notification Bell now and serves as
-- the single source of truth when Web Push notifications are enabled later.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text,
  badge text not null default 'NOTICE' check (
    badge in ('URGENT', 'EXAM', 'NOTES', 'NOTICE', 'UPDATE', 'EVENT')
  ),
  branch_ids uuid[],
  semester_id uuid references public.semesters(id) on delete set null,
  link_url text,
  is_pinned boolean not null default false,
  is_active boolean not null default true,
  expires_on date,
  push_sent_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_notifications_public_feed
  on public.notifications (is_active, is_pinned desc, created_at desc);

alter table public.notifications enable row level security;

revoke all on table public.notifications from anon;
grant select on table public.notifications to anon;
grant select, insert, update, delete on table public.notifications to authenticated;

drop policy if exists "notifications_public_read" on public.notifications;
create policy "notifications_public_read"
  on public.notifications
  for select
  to anon, authenticated
  using (
    is_active = true
    and (expires_on is null or expires_on >= current_date)
  );

drop policy if exists "notifications_main_admin_all" on public.notifications;
create policy "notifications_main_admin_all"
  on public.notifications
  for all
  to authenticated
  using ((select private.is_main_admin()))
  with check ((select private.is_main_admin()));
