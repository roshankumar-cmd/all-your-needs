-- ============================================================================
-- All Your Needs — Storage Buckets & Policies (003_storage.sql)
--   1. public-docs  : Publicly readable approved PDFs. Main Admin write only.
--   2. pending-docs : Private bucket for sub-admin uploads awaiting approval.
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('public-docs', 'public-docs', true, 20971520, array['application/pdf']),
  ('pending-docs', 'pending-docs', false, 20971520, array['application/pdf'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- public-docs policies
drop policy if exists "public_docs_read" on storage.objects;
create policy "public_docs_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'public-docs');

drop policy if exists "public_docs_main_admin_insert" on storage.objects;
create policy "public_docs_main_admin_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'public-docs' and private.is_main_admin());

drop policy if exists "public_docs_main_admin_update" on storage.objects;
create policy "public_docs_main_admin_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'public-docs' and private.is_main_admin())
  with check (bucket_id = 'public-docs' and private.is_main_admin());

drop policy if exists "public_docs_main_admin_delete" on storage.objects;
create policy "public_docs_main_admin_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'public-docs' and private.is_main_admin());

-- pending-docs policies (files stored under <auth.uid()>/<filename>.pdf)
drop policy if exists "pending_docs_select" on storage.objects;
create policy "pending_docs_select"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'pending-docs'
    and (
      private.is_main_admin()
      or (private.is_active_admin() and (storage.foldername(name))[1] = (select auth.uid())::text)
    )
  );

drop policy if exists "pending_docs_insert" on storage.objects;
create policy "pending_docs_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'pending-docs'
    and private.is_active_admin()
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "pending_docs_delete" on storage.objects;
create policy "pending_docs_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'pending-docs'
    and (
      private.is_main_admin()
      or (private.is_active_admin() and (storage.foldername(name))[1] = (select auth.uid())::text)
    )
  );
