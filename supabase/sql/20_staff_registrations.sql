-- ==============================================================================
-- 20_staff_registrations.sql
-- Calyvia Wellness Center - Staff registration (digital personnel file)
-- ==============================================================================
-- A registration is a PERSONNEL RECORD, not a user login. Per the owner's staff
-- management prototype, saving a staff profile must NOT create or activate a
-- system account: an authorised administrator assigns a role and activates
-- access separately, linking the user to this record afterwards.
--
-- Sensitive statutory and banking identifiers are stored encrypted by the API
-- (CryptoService). The table is admin-only; no public/anon access.
--
-- Run in the Supabase SQL editor AFTER 19_remove_legacy_sms_gateway_settings.sql.
-- Idempotent: safe to re-run.
-- ==============================================================================

SET search_path = public, extensions, storage;

CREATE TABLE IF NOT EXISTS public.staff_registrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Employee directory identity
    staff_number TEXT UNIQUE NOT NULL,
    first_name TEXT NOT NULL,
    middle_name TEXT,
    surname TEXT NOT NULL,
    preferred_name TEXT,
    date_of_birth TIMESTAMPTZ,
    gender TEXT,
    nationality TEXT,
    id_number_encrypted TEXT,
    phone TEXT NOT NULL,
    alt_phone TEXT,
    email TEXT,
    marital_status TEXT,
    address TEXT,
    county TEXT,
    photo_path TEXT,

    -- Employment information
    employee_number TEXT,
    job_title TEXT NOT NULL,
    department TEXT NOT NULL,
    employment_type TEXT NOT NULL,
    start_date TIMESTAMPTZ,
    probation_period_months INTEGER,
    probation_end TIMESTAMPTZ,
    contract_start TIMESTAMPTZ,
    contract_end TIMESTAMPTZ,
    reporting_manager TEXT,
    work_station TEXT,
    employment_status TEXT NOT NULL DEFAULT 'Active',
    salary_encrypted TEXT,
    allowances_encrypted TEXT,
    salary_method TEXT,

    -- Statutory and financial information (encrypted by the API)
    statutory_encrypted TEXT,

    -- Emergency contact and next of kin (separate people)
    emergency_contact JSONB,
    next_of_kin JSONB,

    -- Academic and professional qualifications
    qualifications JSONB,

    -- Supporting documents (metadata; the files live in private storage)
    documents JSONB,

    -- Administrative verification and onboarding
    verification JSONB,

    -- Linked system account, created and activated separately by an administrator.
    user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,

    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_registrations_department
    ON public.staff_registrations(department);
CREATE INDEX IF NOT EXISTS idx_staff_registrations_status
    ON public.staff_registrations(employment_status);
CREATE INDEX IF NOT EXISTS idx_staff_registrations_staff_number
    ON public.staff_registrations(staff_number);
CREATE INDEX IF NOT EXISTS idx_staff_registrations_user
    ON public.staff_registrations(user_id);

-- No client access whatsoever: only the authenticated API (service role) reads
-- and writes these records.
ALTER TABLE public.staff_registrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_registrations_api_only ON public.staff_registrations;
CREATE POLICY staff_registrations_api_only ON public.staff_registrations
    USING (false)
    WITH CHECK (false);

-- Private bucket for staff photographs and supporting documents. Only the
-- authenticated API may read it; the admin portal uses short-lived signed URLs.
DO $$
BEGIN
    IF to_regclass('storage.buckets') IS NOT NULL THEN
        INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        VALUES (
            'staff-documents',
            'staff-documents',
            false,
            52428800,
            ARRAY[
                'application/pdf',
                'application/msword',
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'image/png',
                'image/jpeg',
                'image/jpg'
            ]
        )
        ON CONFLICT (id) DO UPDATE SET
            public = false,
            file_size_limit = 52428800,
            allowed_mime_types = ARRAY[
                'application/pdf',
                'application/msword',
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'image/png',
                'image/jpeg',
                'image/jpg'
            ];
        RAISE NOTICE 'staff-documents bucket ready.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- One-time backfill: bring existing staff accounts into the single directory.
-- Every existing user becomes a personnel file linked to their account, so the
-- directory is the one place staff are managed and missing details can be
-- completed on their profile.
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    seq INTEGER;
    rec RECORD;
    first_part TEXT;
    surname_part TEXT;
BEGIN
    IF to_regclass('public.users') IS NULL
       OR to_regclass('public.staff_registrations') IS NULL THEN
        RETURN;
    END IF;

    SELECT COALESCE(MAX(NULLIF(regexp_replace(staff_number, '\D', '', 'g'), '')::INTEGER), 0)
      INTO seq
      FROM public.staff_registrations;

    FOR rec IN
        SELECT u.*,
               sp.department   AS sp_department,
               sp.job_title    AS sp_job_title,
               sp.date_joined  AS sp_date_joined,
               sp.national_id_encrypted AS sp_national_id,
               sp.qualifications AS sp_qualifications,
               sp.emergency_contact AS sp_emergency
          FROM public.users u
          LEFT JOIN public.staff_profiles sp ON sp.user_id = u.id
         WHERE NOT EXISTS (
                   SELECT 1 FROM public.staff_registrations sr WHERE sr.user_id = u.id
               )
         ORDER BY u.created_at
    LOOP
        seq := seq + 1;
        first_part := split_part(rec.full_name, ' ', 1);
        surname_part := NULLIF(trim(substring(rec.full_name from length(first_part) + 1)), '');
        IF surname_part IS NULL THEN
            surname_part := first_part;
            first_part := 'Staff';
        END IF;

        INSERT INTO public.staff_registrations (
            staff_number, first_name, surname, email, phone,
            job_title, department, employment_type, employment_status,
            start_date, id_number_encrypted, qualifications, emergency_contact,
            user_id, created_at, updated_at
        ) VALUES (
            'CW-' || lpad(seq::TEXT, 4, '0'),
            first_part,
            surname_part,
            rec.email::TEXT,
            COALESCE(rec.phone, 'Not provided'),
            COALESCE(rec.sp_job_title, initcap(replace(rec.role::TEXT, '_', ' ')), 'Other'),
            COALESCE(rec.sp_department, 'Administration'),
            'Permanent',
            CASE WHEN rec.is_active AND rec.approval_status = 'APPROVED'
                 THEN 'Active' ELSE 'Suspended' END,
            COALESCE(rec.sp_date_joined, rec.created_at),
            rec.sp_national_id,
            rec.sp_qualifications,
            rec.sp_emergency,
            rec.id,
            COALESCE(rec.created_at, now()),
            now()
        );
    END LOOP;
END $$;

DO $$
BEGIN
    RAISE NOTICE 'staff_registrations table ready.';
END $$;
