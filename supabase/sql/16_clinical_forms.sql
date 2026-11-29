-- ==============================================================================
-- 16_clinical_forms.sql
-- Calyvia Wellness Center Management System (HMIS/EMR)
-- Stores completed owner-controlled clinical forms and their generated PDFs.
--
-- Sensitive clinical/legal records:
--   * Only the authenticated NestJS API (service role) can read/write rows.
--   * anon/authenticated have NO direct table privileges.
--   * PDFs live in the private `patient-documents` bucket; the admin portal
--     receives short-lived signed URLs or downloads through the API.
--
-- Run in the Supabase SQL editor AFTER 15_admission_intake_forms.sql.
-- Idempotent: safe to re-run.
-- ==============================================================================

SET search_path = public, extensions, storage;

CREATE TABLE IF NOT EXISTS public.clinical_forms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
    admission_id UUID REFERENCES public.admissions(id) ON DELETE SET NULL,
    form_type TEXT NOT NULL,
    form_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    pdf_storage_path TEXT NOT NULL,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.clinical_forms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON public.clinical_forms;
CREATE POLICY service_role_all ON public.clinical_forms
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

REVOKE ALL ON public.clinical_forms FROM anon, authenticated;

DROP TRIGGER IF EXISTS trg_clinical_forms_updated_at ON public.clinical_forms;
CREATE TRIGGER trg_clinical_forms_updated_at
    BEFORE UPDATE ON public.clinical_forms
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_clinical_forms_patient_created
    ON public.clinical_forms (patient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_clinical_forms_patient_type
    ON public.clinical_forms (patient_id, form_type);

CREATE INDEX IF NOT EXISTS idx_clinical_forms_admission
    ON public.clinical_forms (admission_id);

-- Verification helpers
-- SELECT id, patient_id, form_type, pdf_storage_path, created_at
-- FROM public.clinical_forms ORDER BY created_at DESC LIMIT 10;
