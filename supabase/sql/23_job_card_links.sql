-- ==============================================================================
-- 23_job_card_links.sql
-- Calyvia Wellness Center - Magic links for casual labourers' job cards
-- ==============================================================================
-- A casual worker is not given a system login. When management assigns them a
-- job card they are sent a signed link instead, which they can open to read the
-- card, acknowledge it, tick off the duties and mark it done. Marking it done
-- notifies both sides and closes the link for good.
--
-- The token is the credential: it is long, random, single-purpose, expiring and
-- revocable, and it only ever exposes one worker's own card. The table is
-- API-only; no client access.
--
-- Run in the Supabase SQL editor AFTER 22_staff_messages.sql.
-- Idempotent: safe to re-run.
-- ==============================================================================

SET search_path = public, extensions, storage;

CREATE TABLE IF NOT EXISTS public.job_card_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- The job card this link opens. Only this record is ever exposed.
    job_card_id UUID NOT NULL REFERENCES public.staff_operations(id) ON DELETE CASCADE,

    -- Unguessable credential (128-bit random). Short enough to live in an SMS.
    token TEXT UNIQUE NOT NULL,

    -- Name the worker typed when acting, since a link cannot authenticate a person.
    casual_name TEXT,

    -- ACTIVE -> ACKNOWLEDGED -> COMPLETED. REVOKED is set by management.
    status TEXT NOT NULL DEFAULT 'ACTIVE',

    expires_at TIMESTAMPTZ NOT NULL,
    acknowledged_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,

    -- Duty tick state and any note the worker adds before marking done.
    duty_statuses JSONB,
    notes TEXT,

    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT job_card_links_status_check
        CHECK (status IN ('ACTIVE', 'ACKNOWLEDGED', 'COMPLETED', 'REVOKED'))
);

-- Lookup by token happens on every open of the public page.
CREATE INDEX IF NOT EXISTS idx_job_card_links_token ON public.job_card_links (token);
CREATE INDEX IF NOT EXISTS idx_job_card_links_job_card ON public.job_card_links (job_card_id);

-- No client access: only the authenticated API reads and writes these rows.
ALTER TABLE public.job_card_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS job_card_links_api_only ON public.job_card_links;
CREATE POLICY job_card_links_api_only ON public.job_card_links
    USING (false)
    WITH CHECK (false);

DO $$
BEGIN
    RAISE NOTICE 'job_card_links table ready.';
END $$;
