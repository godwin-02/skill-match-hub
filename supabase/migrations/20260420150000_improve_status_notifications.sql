-- Improve the application status change notification messages
-- so students receive clear, human-readable notifications.

CREATE OR REPLACE FUNCTION public.notify_application_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  job_title TEXT;
  notif_title TEXT;
  notif_body  TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    SELECT title INTO job_title FROM public.jobs WHERE id = NEW.job_id;

    CASE NEW.status
      WHEN 'shortlisted' THEN
        notif_title := 'You have been shortlisted';
        notif_body  := 'Congratulations! You have been shortlisted for "' || COALESCE(job_title, 'a job') || '".';
      WHEN 'interview' THEN
        notif_title := 'Interview invitation';
        notif_body  := 'You have been invited to interview for "' || COALESCE(job_title, 'a job') || '".';
      WHEN 'accepted' THEN
        notif_title := 'You have been hired!';
        notif_body  := 'Great news! You have been accepted for "' || COALESCE(job_title, 'a job') || '".';
      WHEN 'rejected' THEN
        notif_title := 'Application update';
        notif_body  := 'Your application for "' || COALESCE(job_title, 'a job') || '" was not selected this time.';
      ELSE
        notif_title := 'Application updated';
        notif_body  := 'Your application for "' || COALESCE(job_title, 'a job') || '" status changed to ' || NEW.status::text || '.';
    END CASE;

    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      NEW.student_id,
      'application_status',
      notif_title,
      notif_body,
      '/applications'
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_application_status ON public.applications;
CREATE TRIGGER trg_notify_application_status
AFTER UPDATE ON public.applications
FOR EACH ROW EXECUTE FUNCTION public.notify_application_status();
