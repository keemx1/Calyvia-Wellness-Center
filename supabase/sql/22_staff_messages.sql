-- ==============================================================================
-- 22_staff_messages.sql
-- Calyvia Wellness Center - Staff communication centre (internal chat)
-- ==============================================================================
-- A staff message is a short INTERNAL NOTE between two signed-in staff members:
-- "the new requisition is ready", "please cover the 4pm session", etc. It is a
-- simple one-to-one thread: sender, recipient, body, and when the recipient
-- read it (read_at is NULL while unread, so the sidebar can show a badge).
--
-- Messages are written through the authenticated API only; no client access.
--
-- Run in the Supabase SQL editor AFTER 21_staff_calendar_events.sql.
-- Idempotent: safe to re-run.
-- ==============================================================================

SET search_path = public, extensions, storage;

CREATE TABLE IF NOT EXISTS public.staff_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    sender_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    recipient_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,

    -- NULL until the recipient opens the thread
    read_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The recipient's inbox (badge + thread loading) and each conversation thread.
CREATE INDEX IF NOT EXISTS idx_staff_messages_recipient_created
    ON public.staff_messages(recipient_id, created_at);
CREATE INDEX IF NOT EXISTS idx_staff_messages_pair_created
    ON public.staff_messages(sender_id, recipient_id, created_at);

-- No client access whatsoever: only the authenticated API (service role) reads
-- and writes these messages.
ALTER TABLE public.staff_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_messages_api_only ON public.staff_messages;
CREATE POLICY staff_messages_api_only ON public.staff_messages
    USING (false)
    WITH CHECK (false);

DO $$
BEGIN
    RAISE NOTICE 'staff_messages table ready.';
END $$;
