-- ============================================================================
-- All Your Needs — About, Team & Contact (011_site_about_contact.sql)
-- Adds:
--   1. public.site_settings   (singleton row for About story + Contact details)
--   2. public.team_members    (Creator spotlight + other contributors & photos)
--   3. public.contact_messages (Student contact/feedback inbox for Main Admin)
-- ============================================================================

create table if not exists public.site_settings (
  id text primary key default 'default' check (id = 'default'),
  about_tagline text not null default 'Built by students, for every lecture day.',
  about_story text not null default 'All Your Needs was created to keep daily class overviews, notes, homework, assignments, syllabus progress, important questions, exams, hackathons, and announcements in one calm, organized place.',
  contact_email text,
  contact_phone text,
  contact_location text,
  response_hours text,
  github_url text check (github_url is null or github_url ~* '^https?://'),
  linkedin_url text check (linkedin_url is null or linkedin_url ~* '^https?://'),
  instagram_url text check (instagram_url is null or instagram_url ~* '^https?://'),
  website_url text check (website_url is null or website_url ~* '^https?://'),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_site_settings_updated_at on public.site_settings;
create trigger trg_site_settings_updated_at
  before update on public.site_settings
  for each row execute function public.set_updated_at();

alter table public.site_settings enable row level security;
revoke all on table public.site_settings from anon, authenticated;
grant select on table public.site_settings to anon, authenticated;
grant insert, update, delete on table public.site_settings to authenticated;

drop policy if exists "site_settings_public_read" on public.site_settings;
create policy "site_settings_public_read"
  on public.site_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "site_settings_main_admin_insert" on public.site_settings;
create policy "site_settings_main_admin_insert"
  on public.site_settings for insert
  to authenticated
  with check ((select private.is_main_admin()));

drop policy if exists "site_settings_main_admin_update" on public.site_settings;
create policy "site_settings_main_admin_update"
  on public.site_settings for update
  to authenticated
  using ((select private.is_main_admin()))
  with check ((select private.is_main_admin()));

drop policy if exists "site_settings_main_delete" on public.site_settings;
drop policy if exists "site_settings_main_admin_delete" on public.site_settings;
create policy "site_settings_main_admin_delete"
  on public.site_settings for delete
  to authenticated
  using ((select private.is_main_admin()));

-- ----------------------------------------------------------------------------
-- Team Members (Creator + Contributors)
-- ----------------------------------------------------------------------------
create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  role_title text not null check (char_length(btrim(role_title)) between 1 and 100),
  branch_label text check (branch_label is null or char_length(branch_label) <= 60),
  bio text check (bio is null or char_length(bio) <= 1000),
  photo_path text,
  photo_url text check (photo_url is null or photo_url ~* '^https?://'),
  is_creator boolean not null default false,
  email text check (email is null or char_length(email) <= 160),
  github_url text check (github_url is null or github_url ~* '^https?://'),
  linkedin_url text check (linkedin_url is null or linkedin_url ~* '^https?://'),
  instagram_url text check (instagram_url is null or instagram_url ~* '^https?://'),
  sort_order int not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_team_members_display
  on public.team_members (is_visible, is_creator desc, sort_order asc, created_at asc);

drop trigger if exists trg_team_members_updated_at on public.team_members;
create trigger trg_team_members_updated_at
  before update on public.team_members
  for each row execute function public.set_updated_at();

alter table public.team_members enable row level security;
revoke all on table public.team_members from anon, authenticated;
grant select on table public.team_members to anon, authenticated;
grant insert, update, delete on table public.team_members to authenticated;

drop policy if exists "team_members_read" on public.team_members;
create policy "team_members_read"
  on public.team_members for select
  to anon, authenticated
  using (is_visible = true or (select private.is_main_admin()));

drop policy if exists "team_members_main_admin_insert" on public.team_members;
create policy "team_members_main_admin_insert"
  on public.team_members for insert
  to authenticated
  with check ((select private.is_main_admin()));

drop policy if exists "team_members_main_admin_update" on public.team_members;
create policy "team_members_main_admin_update"
  on public.team_members for update
  to authenticated
  using ((select private.is_main_admin()))
  with check ((select private.is_main_admin()));

drop policy if exists "team_members_main_admin_delete" on public.team_members;
create policy "team_members_main_admin_delete"
  on public.team_members for delete
  to authenticated
  using ((select private.is_main_admin()));

-- ----------------------------------------------------------------------------
-- Contact Messages Inbox (public INSERT, Main Admin read/update/delete)
-- ----------------------------------------------------------------------------
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  sender_name text not null check (char_length(btrim(sender_name)) between 1 and 120),
  sender_email text check (sender_email is null or char_length(sender_email) <= 160),
  batch_label text check (batch_label is null or char_length(batch_label) <= 60),
  subject text not null check (char_length(btrim(subject)) between 1 and 160),
  message text not null check (char_length(btrim(message)) between 5 and 2500),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_contact_messages_inbox
  on public.contact_messages (is_read, created_at desc);

alter table public.contact_messages enable row level security;
revoke all on table public.contact_messages from anon, authenticated;
grant insert on table public.contact_messages to anon, authenticated;
grant select, update, delete on table public.contact_messages to authenticated;

drop policy if exists "contact_messages_public_insert" on public.contact_messages;
create policy "contact_messages_public_insert"
  on public.contact_messages for insert
  to anon, authenticated
  with check (
    is_read = false
    and char_length(btrim(sender_name)) between 1 and 120
    and char_length(btrim(subject)) between 1 and 160
    and char_length(btrim(message)) between 5 and 2500
  );

drop policy if exists "contact_messages_main_admin_select" on public.contact_messages;
create policy "contact_messages_main_admin_select"
  on public.contact_messages for select
  to authenticated
  using ((select private.is_main_admin()));

drop policy if exists "contact_messages_main_admin_update" on public.contact_messages;
create policy "contact_messages_main_admin_update"
  on public.contact_messages for update
  to authenticated
  using ((select private.is_main_admin()))
  with check ((select private.is_main_admin()));

drop policy if exists "contact_messages_main_admin_delete" on public.contact_messages;
create policy "contact_messages_main_admin_delete"
  on public.contact_messages for delete
  to authenticated
  using ((select private.is_main_admin()));

-- ----------------------------------------------------------------------------
-- Seed Default Site Info & Creator Entry
-- ----------------------------------------------------------------------------
insert into public.site_settings (id, contact_email)
values ('default', 'krroshan24122008@gmail.com')
on conflict (id) do nothing;

insert into public.team_members (
  full_name,
  role_title,
  branch_label,
  bio,
  is_creator,
  email,
  sort_order,
  is_visible
)
select
  'Roshan Kumar',
  'Creator & Main Admin',
  'B.Tech CSE',
  'Creator of All Your Needs. Update this bio and upload your photo anytime from Admin -> About & Contact.',
  true,
  'krroshan24122008@gmail.com',
  0,
  true
where not exists (select 1 from public.team_members);
