-- ============================================================================
-- Migration 027: Homepage "What's New" Mini Feed
-- ============================================================================
-- Stores short homepage highlight cards (new uploads, site updates, promos,
-- and notices) shown directly below the Open button on the landing page.

create table if not exists public.homepage_updates (
  id uuid primary key default gen_random_uuid(),
  badge text not null default 'NEW UPLOAD' check (
    badge in ('NEW UPLOAD', 'SITE UPDATE', 'PROMO', 'NOTICE')
  ),
  message text not null,
  cta_label text,
  cta_url text,
  is_pinned boolean not null default false,
  is_active boolean not null default true,
  expires_on date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_homepage_updates_public_feed
  on public.homepage_updates (is_active, is_pinned desc, created_at desc);

alter table public.homepage_updates enable row level security;

revoke all on table public.homepage_updates from anon;
grant select on table public.homepage_updates to anon;
grant select, insert, update, delete on table public.homepage_updates to authenticated;

drop policy if exists "homepage_updates_public_read" on public.homepage_updates;
create policy "homepage_updates_public_read"
  on public.homepage_updates
  for select
  to anon, authenticated
  using (
    is_active = true
    and (expires_on is null or expires_on >= current_date)
  );

drop policy if exists "homepage_updates_main_admin_all" on public.homepage_updates;
create policy "homepage_updates_main_admin_all"
  on public.homepage_updates
  for all
  to authenticated
  using ((select private.is_main_admin()))
  with check ((select private.is_main_admin()));
