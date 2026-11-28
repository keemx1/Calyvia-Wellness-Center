-- ==============================================================================
-- 13_website_gallery.sql
-- Calyvia Wellness Center Management System (HMIS/EMR)
-- Owner-managed public website gallery.
--
-- Safety model:
--   * Only the authenticated NestJS API (service role) writes images and rows.
--   * anon/authenticated have NO privileges on the base table.
--   * `published_website_gallery_images` is the only public object and
--     hard-filters to visible rows.
--   * Files live in a public-read Supabase Storage bucket; uploads are only
--     possible with the service role because no client policies are granted.
--
-- Run in the Supabase SQL editor AFTER 12_cms_public_content.sql.
-- Idempotent: safe to re-run.
-- ==============================================================================

SET search_path = public, extensions, storage;

-- ------------------------------------------------------------------------------
-- 1. Gallery metadata table
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.website_gallery_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    storage_path TEXT UNIQUE NOT NULL,
    public_url TEXT NOT NULL,
    title TEXT NOT NULL,
    alt_text TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Interior',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_visible BOOLEAN NOT NULL DEFAULT TRUE,
    uploaded_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.website_gallery_images ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON public.website_gallery_images;
CREATE POLICY service_role_all ON public.website_gallery_images
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

REVOKE ALL ON public.website_gallery_images FROM anon, authenticated;

DROP TRIGGER IF EXISTS trg_website_gallery_images_updated_at ON public.website_gallery_images;
CREATE TRIGGER trg_website_gallery_images_updated_at
    BEFORE UPDATE ON public.website_gallery_images
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_website_gallery_visible_order
    ON public.website_gallery_images (is_visible, sort_order, created_at);

-- ------------------------------------------------------------------------------
-- 2. Public read-only view used by the website build
-- ------------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.published_website_gallery_images
WITH (security_barrier = true)
AS
SELECT
    id,
    public_url,
    title,
    alt_text,
    category,
    sort_order,
    created_at,
    updated_at
FROM public.website_gallery_images
WHERE is_visible = TRUE;

REVOKE ALL ON public.published_website_gallery_images FROM anon, authenticated;
GRANT SELECT ON public.published_website_gallery_images TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 3. Storage bucket
--    Public read is intentional (these images appear on the public website).
--    No storage policies are created for anon/authenticated, so only the
--    service role can upload, replace or remove objects.
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'website-gallery',
    'website-gallery',
    TRUE,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ------------------------------------------------------------------------------
-- 4. Verification helper
-- ------------------------------------------------------------------------------
-- SELECT count(*) AS visible_gallery_images FROM public.published_website_gallery_images;
-- SELECT id, public, file_size_limit FROM storage.buckets WHERE id = 'website-gallery';
