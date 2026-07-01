-- Update the notify_new_application trigger function with the correct title/body
-- and ensure it uses SECURITY DEFINER so it bypasses RLS when inserting
-- the notification for the company user.

CREATE OR REPLACE FUNCTION public.notify_new_application()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  company_uid UUID;
  job_title   TEXT;
  student_name TEXT;
BEGIN
  -- Get company owner and job title
  SELECT j.company_id, j.title
    INTO company_uid, job_title
  FROM public.jobs j
  WHERE j.id = NEW.job_id;

  -- Get student name for a richer message
  SELECT p.full_name
    INTO student_name
  FROM public.profiles p
  WHERE p.id = NEW.student_id;

  IF company_uid IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      company_uid,
      'new_application',
      'New Application',
      COALESCE(student_name, 'A student') || ' applied to your job "' || COALESCE(job_title, 'your job') || '".',
      '/company/jobs/' || NEW.job_id || '/applicants'
    );
  END IF;

  RETURN NEW;
END;
$$;

-- Re-attach trigger (idempotent)
DROP TRIGGER IF EXISTS trg_notify_new_application ON public.applications;
CREATE TRIGGER trg_notify_new_application
AFTER INSERT ON public.applications
FOR EACH ROW EXECUTE FUNCTION public.notify_new_application();
