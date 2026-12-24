-- ============================================================================
-- All Your Needs — Support Visibility Toggle (014_site_support_toggle.sql)
-- Adds support_enabled boolean to public.site_settings so Main Admin can
-- show or hide the Support section across the public site anytime.
-- ============================================================================

alter table public.site_settings
  add column if not exists support_enabled boolean not null default true;
