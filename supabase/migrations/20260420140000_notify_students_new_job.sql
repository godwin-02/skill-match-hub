-- ============================================================
-- Notify all students when a new job is posted
-- Uses SECURITY DEFINER to bypass RLS (runs as DB owner)
-- ============================================================

CREATE OR REPLACE FUNCTION public.notify_students_new_job()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  company_name TEXT;
  student_uid  UUID;
BEGIN
  -- Only fire for open jobs
  IF NEW.is_open = false THEN
    RETURN NEW;
  END IF;

  -- Get company name
  SELECT cp.company_name
    INTO company_name
  FROM public.company_profiles cp
  WHERE cp.user_id = NEW.company_id;

  -- Fan out one notification per student
  FOR student_uid IN
    SELECT ur.user_id
    FROM public.user_roles ur
    WHERE ur.role = 'student'
      AND ur.user_id != NEW.company_id  -- safety: exclude self
  LOOP
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      student_uid,
      'new_job',
      'New Job Posted',
      NEW.title || ' at ' || COALESCE(company_name, 'a company'),
      '/jobs/' || NEW.id
    );
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_students_new_job ON public.jobs;
CREATE TRIGGER trg_notify_students_new_job
AFTER INSERT ON public.jobs
FOR EACH ROW EXECUTE FUNCTION public.notify_students_new_job();
