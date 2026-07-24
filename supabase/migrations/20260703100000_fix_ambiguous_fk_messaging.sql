-- ============================================================
-- FIX: Remove ambiguous FK on applications.student_id
-- ============================================================
-- The migration 20260420110000_fix_fk_joins.sql added TWO foreign keys
-- from applications.student_id:
--   1. applications_student_id_profiles_fkey       → profiles(id)
--   2. applications_student_id_student_profiles_fkey → student_profiles(user_id)
--
-- PostgREST sees both and throws:
--   "Could not embed because more than one relationship was found for applications.student_id"
--
-- Fix: keep only the profiles FK (which is the one Messages.tsx actually uses),
-- drop the student_profiles FK (applications don't need to embed student_profiles directly).
-- ============================================================

-- Drop the conflicting FK
ALTER TABLE public.applications
  DROP CONSTRAINT IF EXISTS applications_student_id_student_profiles_fkey;

-- Keep (or recreate) the single correct FK to profiles
-- (may already exist from the fix_fk_joins migration)
ALTER TABLE public.applications
  DROP CONSTRAINT IF EXISTS applications_student_id_profiles_fkey;

ALTER TABLE public.applications
  ADD CONSTRAINT applications_student_id_profiles_fkey
  FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

-- ============================================================
-- Ensure messages table sender_id has a FK (PostgREST join support)
-- ============================================================
ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_sender_id_fkey;

ALTER TABLE public.messages
  ADD CONSTRAINT messages_sender_id_fkey
  FOREIGN KEY (sender_id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- ============================================================
-- Ensure messages is in the realtime publication
-- (idempotent — safe to run again)
-- ============================================================
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
-- Ensure notifications is in the realtime publication
-- ============================================================
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
-- Re-create notify_new_message trigger cleanly
-- (SECURITY DEFINER bypasses RLS when inserting notification)
-- ============================================================
CREATE OR REPLACE FUNCTION public.notify_new_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  student_uid UUID;
  company_uid UUID;
  job_title   TEXT;
  recipient   UUID;
  sender_name TEXT;
BEGIN
  SELECT a.student_id, j.company_id, j.title
    INTO student_uid, company_uid, job_title
  FROM public.applications a
  JOIN public.jobs j ON j.id = a.job_id
  WHERE a.id = NEW.application_id;

  -- Determine recipient (the other party)
  IF NEW.sender_id = student_uid THEN
    recipient := company_uid;
  ELSE
    recipient := student_uid;
  END IF;

  -- Get sender display name for a richer notification
  SELECT full_name INTO sender_name
  FROM public.profiles
  WHERE id = NEW.sender_id;

  IF recipient IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      recipient,
      'new_message',
      COALESCE(sender_name, 'New message'),
      COALESCE(sender_name, 'Someone') || ' sent a message about "' || COALESCE(job_title, 'an application') || '".',
      '/messages/' || NEW.application_id
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_new_message ON public.messages;
CREATE TRIGGER trg_notify_new_message
AFTER INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.notify_new_message();

-- ============================================================
-- Ensure messages RLS is tight and correct
-- ============================================================
DROP POLICY IF EXISTS messages_select_participants  ON public.messages;
DROP POLICY IF EXISTS messages_insert_participant   ON public.messages;
DROP POLICY IF EXISTS messages_update_recipient     ON public.messages;
DROP POLICY IF EXISTS messages_delete_sender        ON public.messages;

CREATE POLICY messages_select_participants ON public.messages
  FOR SELECT TO authenticated
  USING (
    public.is_application_participant(application_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::app_role)
  );

CREATE POLICY messages_insert_participant ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND public.is_application_participant(application_id, auth.uid())
  );

CREATE POLICY messages_update_recipient ON public.messages
  FOR UPDATE TO authenticated
  USING (
    public.is_application_participant(application_id, auth.uid())
  );

CREATE POLICY messages_delete_sender ON public.messages
  FOR DELETE TO authenticated
  USING (auth.uid() = sender_id);

-- ============================================================
-- Ensure notifications RLS allows the trigger to insert
-- and authenticated users can see their own
-- ============================================================
DROP POLICY IF EXISTS "notifications_insert_authenticated" ON public.notifications;
DROP POLICY IF EXISTS "notifications_insert_self"          ON public.notifications;
DROP POLICY IF EXISTS "notifications_insert_self_or_system" ON public.notifications;

CREATE POLICY "notifications_insert_authenticated" ON public.notifications
  FOR INSERT TO authenticated WITH CHECK (true);
