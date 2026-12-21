-- ============================================================================
-- Allow Image Attachments alongside PDFs (010_allow_image_uploads.sql)
-- Allowed: PDF, JPEG, PNG, WebP, GIF (max 20 MB). No SVG (XSS safety).
-- ============================================================================

update storage.buckets
set allowed_mime_types = array[
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif'
]
where id in ('public-docs', 'pending-docs');
