-- Allow authenticated users to insert notifications for any user_id.
-- This is required for:
--   1. Companies notifying students of new jobs
--   2. Students notifying companies of new applications (client-side fallback)
-- The DB triggers (SECURITY DEFINER) already bypass RLS, so this only
-- affects client-side inserts.

DROP POLICY IF EXISTS "notifications_insert_self" ON public.notifications;
CREATE POLICY "notifications_insert_authenticated" ON public.notifications
  FOR INSERT TO authenticated WITH CHECK (true);
