-- ==============================================================================
-- 17_workforce_roles_operations.sql
-- Adds the four non-clinical staff roles, their private work registers, and the
-- marketing follow-up columns used by the CRM lead register.
--
-- Run after 16_clinical_forms.sql. Idempotent: safe to re-run.
-- All operational data is writable only through the authenticated NestJS API
-- (service role). anon/authenticated have no direct table privileges.
-- ==============================================================================

SET search_path = public, extensions;

-- ------------------------------------------------------------------------------
-- 1. Extend the existing UserRole enum without recreating the database
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    ALTER TYPE public."UserRole" ADD VALUE IF NOT EXISTS 'DIGITAL_MARKETER';
    ALTER TYPE public."UserRole" ADD VALUE IF NOT EXISTS 'JANITOR';
    ALTER TYPE public."UserRole" ADD VALUE IF NOT EXISTS 'SECURITY_OFFICER';
    ALTER TYPE public."UserRole" ADD VALUE IF NOT EXISTS 'CHEF';
END $$;

-- ------------------------------------------------------------------------------
-- 2. Generic private register for all non-clinical work records
--    domain: MARKETING | JANITOR | SECURITY | CHEF
--    recordType: TASK, CONTENT, ACTIVITY, EXPENSE, JOB_CARD, VISIT, ISSUE,
--                SHIFT, VISITOR, ROOM_INSPECTION, PATROL, INCIDENT, HANDOVER,
--                MEAL, KITCHEN_CHECK, STOCK, REQUISITION, ...
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff_operations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    domain TEXT NOT NULL,
    record_type TEXT NOT NULL,
    title TEXT,
    status TEXT NOT NULL DEFAULT 'NEW',
    performed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    assigned_to UUID REFERENCES public.users(id) ON DELETE SET NULL,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    due_at TIMESTAMPTZ,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.staff_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    domain TEXT NOT NULL,
    report_type TEXT NOT NULL,
    period_start DATE,
    period_end DATE,
    summary TEXT NOT NULL,
    challenges TEXT,
    next_steps TEXT,
    notes TEXT,
    submitted_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.staff_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON public.staff_operations;
CREATE POLICY service_role_all ON public.staff_operations
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS service_role_all ON public.staff_reports;
CREATE POLICY service_role_all ON public.staff_reports
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

REVOKE ALL ON public.staff_operations FROM anon, authenticated;
REVOKE ALL ON public.staff_reports FROM anon, authenticated;

DROP TRIGGER IF EXISTS trg_staff_operations_updated_at ON public.staff_operations;
CREATE TRIGGER trg_staff_operations_updated_at
    BEFORE UPDATE ON public.staff_operations
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_staff_reports_updated_at ON public.staff_reports;
CREATE TRIGGER trg_staff_reports_updated_at
    BEFORE UPDATE ON public.staff_reports
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_staff_operations_domain_type
    ON public.staff_operations (domain, record_type, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_operations_performed_by
    ON public.staff_operations (performed_by, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_operations_assigned_to
    ON public.staff_operations (assigned_to, due_at);
CREATE INDEX IF NOT EXISTS idx_staff_reports_domain_created
    ON public.staff_reports (domain, created_at DESC);

-- ------------------------------------------------------------------------------
-- 3. Marketing enquiries reuse the existing CRM leads register
-- ------------------------------------------------------------------------------
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS service_interest TEXT;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS next_follow_up_date DATE;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS follow_up_owner TEXT;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS follow_up_note TEXT;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS follow_up_status TEXT DEFAULT 'New';

CREATE INDEX IF NOT EXISTS idx_leads_follow_up_status
    ON public.leads (follow_up_status, next_follow_up_date);
CREATE INDEX IF NOT EXISTS idx_leads_follow_up_owner
    ON public.leads (follow_up_owner);

-- Verification helpers
-- SELECT id, domain, record_type, status, occurred_at FROM public.staff_operations ORDER BY created_at DESC LIMIT 10;
-- SELECT id, domain, report_type, submitted_by, created_at FROM public.staff_reports ORDER BY created_at DESC LIMIT 10;
-- SELECT full_name, phone, follow_up_status, next_follow_up_date FROM public.leads ORDER BY created_at DESC LIMIT 10;
