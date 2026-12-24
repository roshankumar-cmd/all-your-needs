-- ============================================================================
-- All Your Needs — Support (UPI QR & UPI ID) (013_site_support_upi.sql)
-- Adds Main-Admin-configurable UPI support fields to public.site_settings.
-- RLS on public.site_settings already allows:
--   - SELECT for anon & authenticated (using (true), no private.* calls)
--   - INSERT / UPDATE / DELETE for authenticated main_admin only
-- ============================================================================

alter table public.site_settings
  add column if not exists support_account_name text
    check (support_account_name is null or char_length(support_account_name) <= 120),
  add column if not exists support_upi_id text
    check (support_upi_id is null or char_length(support_upi_id) <= 120),
  add column if not exists support_qr_path text,
  add column if not exists support_qr_url text
    check (support_qr_url is null or support_qr_url ~* '^https?://');

update public.site_settings
set support_account_name = coalesce(support_account_name, 'Roshan Kumar')
where id = 'default';
