-- ============================================================================
-- Fix team_members SELECT policy for anonymous (logged-out) visitors
-- (012_fix_team_members_anon_rls.sql)
--
-- Root cause: `team_members_read` targeted both `anon` and `authenticated`
-- and referenced `private.is_main_admin()`. Because `anon` has no USAGE on
-- schema `private` (by design), Postgres rejected SELECT for logged-out users.
-- Splitting into disjoint role policies keeps `private` locked down while
-- letting everyone see visible team members on /about.
-- ============================================================================

drop policy if exists "team_members_read" on public.team_members;
drop policy if exists "team_members_anon_read" on public.team_members;
drop policy if exists "team_members_auth_read" on public.team_members;

create policy "team_members_anon_read"
  on public.team_members for select
  to anon
  using (is_visible = true);

create policy "team_members_auth_read"
  on public.team_members for select
  to authenticated
  using (is_visible = true or (select private.is_main_admin()));
