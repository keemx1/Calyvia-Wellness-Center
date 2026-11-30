-- ==============================================================================
-- 18_programme_admission_forms.sql
-- Calyvia Wellness Center Management System (HMIS/EMR)
-- Stores completed programme admission documents (starting with Rehabilitation)
-- and their generated PDFs. Signatures are captured with signer name, timestamp
-- and staff witness metadata and are embedded into the PDF at save time.
--
-- Sensitive clinical/legal records:
--   * Only the authenticated NestJS API (service role) can read/write rows.
--   * anon/authenticated have NO direct table privileges.
--   * PDFs live in the private `patient-documents` bucket; the admin portal
--     receives short-lived signed URLs or downloads through the API.
--
-- Run in the Supabase SQL editor AFTER 16_clinical_forms.sql.
-- Idempotent: safe to re-run.
-- ==============================================================================

SET search_path = public, extensions, storage;

CREATE TABLE IF NOT EXISTS public.programme_admission_forms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
    admission_id UUID REFERENCES public.admissions(id) ON DELETE SET NULL,
    batch_id UUID NOT NULL,
    programme_id TEXT NOT NULL,
    programme_name TEXT NOT NULL,
    programme_mode TEXT NOT NULL,
    admission_type TEXT NOT NULL,
    emergency BOOLEAN NOT NULL DEFAULT false,
    form_type TEXT NOT NULL,
    form_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    pdf_storage_path TEXT NOT NULL,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.programme_admission_forms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON public.programme_admission_forms;
CREATE POLICY service_role_all ON public.programme_admission_forms
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

REVOKE ALL ON public.programme_admission_forms FROM anon, authenticated;

DROP TRIGGER IF EXISTS trg_programme_admission_forms_updated_at
    ON public.programme_admission_forms;
CREATE TRIGGER trg_programme_admission_forms_updated_at
    BEFORE UPDATE ON public.programme_admission_forms
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_programme_admission_forms_patient_created
    ON public.programme_admission_forms (patient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_programme_admission_forms_batch
    ON public.programme_admission_forms (batch_id);

CREATE INDEX IF NOT EXISTS idx_programme_admission_forms_patient_type
    ON public.programme_admission_forms (patient_id, form_type);

CREATE INDEX IF NOT EXISTS idx_programme_admission_forms_admission
    ON public.programme_admission_forms (admission_id);

-- Verification helper
-- SELECT id, patient_id, batch_id, programme_id, form_type, created_at
-- FROM public.programme_admission_forms ORDER BY created_at DESC LIMIT 10;
