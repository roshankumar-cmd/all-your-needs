-- Support chapter-wise compiled complete notes (ongoing till date or completed)
-- inside class_notes so admins can upload/replace one compiled PDF per chapter
-- while reusing existing RLS, sub-admin approvals, attachments, and drag-and-drop ordering.

alter table public.class_notes
  add column if not exists is_chapter_complete boolean not null default false;

alter table public.class_notes
  add column if not exists chapter_status text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'class_notes_chapter_status_check'
  ) then
    alter table public.class_notes
      add constraint class_notes_chapter_status_check
      check (chapter_status is null or chapter_status in ('ongoing', 'completed'));
  end if;
end $$;
