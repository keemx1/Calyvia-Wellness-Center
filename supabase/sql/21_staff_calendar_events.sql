-- ==============================================================================
-- 21_staff_calendar_events.sql
-- Calyvia Wellness Center - Shared calendar of events (facility day planner)
-- ==============================================================================
-- The calendar of events is a SHARED DAY PLANNER for the whole facility: anyone
-- signed in can add and update what is to be done on a specific day (e.g.
-- "14:00 - family session in Room 2", "Thursday - weekly requisition"). An
-- entry is an operational note, not a clinical record, and may carry just a
-- day or a day with an "HH:MM" time window.
--
-- Entries are written through the authenticated API only; no client access.
--
-- Run in the Supabase SQL editor AFTER 20_staff_registrations.sql.
-- Idempotent: safe to re-run.
-- ==============================================================================

SET search_path = public, extensions, storage;

CREATE TABLE IF NOT EXISTS public.staff_calendar_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    title TEXT NOT NULL,
    notes TEXT,

    -- The day the entry belongs to, with an optional "HH:MM" time window
    event_date DATE NOT NULL,
    start_time TEXT,
    end_time TEXT,

    category TEXT,

    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_calendar_events_event_date
    ON public.staff_calendar_events(event_date);

-- No client access whatsoever: only the authenticated API (service role) reads
-- and writes these entries.
ALTER TABLE public.staff_calendar_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_calendar_events_api_only ON public.staff_calendar_events;
CREATE POLICY staff_calendar_events_api_only ON public.staff_calendar_events
    USING (false)
    WITH CHECK (false);

DO $$
BEGIN
    RAISE NOTICE 'staff_calendar_events table ready.';
END $$;
