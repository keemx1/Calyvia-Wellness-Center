-- ==============================================================================
-- 15_admission_intake_forms.sql
-- Calyvia Wellness Center Management System (HMIS/EMR)
-- Stores completed admission/client intake forms and their generated PDFs.
--
-- The filled form is sensitive clinical data:
--   * Only the authenticated NestJS API (service role) can read/write the row.
--   * anon/authenticated have NO direct table privileges.
--   * The PDF itself lives in the private `patient-documents` bucket; links
--     returned to the admin portal are short-lived signed URLs.
--
-- Run in the Supabase SQL editor AFTER 14_website_gallery_seed_existing.sql.
-- Idempotent: safe to re-run.
-- ==============================================================================

SET search_path = public, extensions, storage;

-- ------------------------------------------------------------------------------
-- 1. Intake form records
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admission_intake_forms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
    admission_id UUID REFERENCES public.admissions(id) ON DELETE SET NULL,
    form_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    pdf_storage_path TEXT NOT NULL,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.admission_intake_forms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON public.admission_intake_forms;
CREATE POLICY service_role_all ON public.admission_intake_forms
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

REVOKE ALL ON public.admission_intake_forms FROM anon, authenticated;

DROP TRIGGER IF EXISTS trg_admission_intake_forms_updated_at ON public.admission_intake_forms;
CREATE TRIGGER trg_admission_intake_forms_updated_at
    BEFORE UPDATE ON public.admission_intake_forms
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_admission_intake_forms_patient_created
    ON public.admission_intake_forms (patient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admission_intake_forms_admission
    ON public.admission_intake_forms (admission_id);

-- ------------------------------------------------------------------------------
-- 2. Verification helpers
-- ------------------------------------------------------------------------------
-- SELECT id, patient_id, admission_id, pdf_storage_path, created_at
-- FROM public.admission_intake_forms
-- ORDER BY created_at DESC LIMIT 10;
--
-- SELECT id, name, public, allowed_mime_types
-- FROM storage.buckets
-- WHERE id = 'patient-documents';
