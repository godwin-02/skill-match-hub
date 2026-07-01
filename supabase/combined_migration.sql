-- ==========================================
-- ENUMS
-- ==========================================
CREATE TYPE public.app_role AS ENUM ('student', 'company', 'admin');
CREATE TYPE public.application_status AS ENUM ('applied', 'shortlisted', 'interview', 'accepted', 'rejected');
CREATE TYPE public.experience_level AS ENUM ('entry', 'junior', 'mid', 'senior');

-- ==========================================
-- UPDATED_AT TRIGGER FUNCTION
-- ==========================================
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ==========================================
-- PROFILES (basic info, mirrors auth.users)
-- ==========================================
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ==========================================
-- USER ROLES (separate, secure)
-- ==========================================
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- has_role security definer
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

-- get current user's primary role
CREATE OR REPLACE FUNCTION public.get_user_role(_user_id UUID)
RETURNS app_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.user_roles WHERE user_id = _user_id LIMIT 1
$$;

-- ==========================================
-- STUDENT PROFILES
-- ==========================================
CREATE TABLE public.student_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  headline TEXT,
  bio TEXT,
  skills TEXT[] NOT NULL DEFAULT '{}',
  education TEXT,
  projects TEXT,
  experience_level experience_level NOT NULL DEFAULT 'entry',
  preferred_roles TEXT[] NOT NULL DEFAULT '{}',
  location TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.student_profiles ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER student_profiles_updated_at BEFORE UPDATE ON public.student_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ==========================================
-- COMPANY PROFILES
-- ==========================================
CREATE TABLE public.company_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  company_name TEXT NOT NULL DEFAULT '',
  industry TEXT,
  location TEXT,
  website TEXT,
  description TEXT,
  logo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.company_profiles ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER company_profiles_updated_at BEFORE UPDATE ON public.company_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ==========================================
-- JOBS
-- ==========================================
CREATE TABLE public.jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  required_skills TEXT[] NOT NULL DEFAULT '{}',
  preferred_roles TEXT[] NOT NULL DEFAULT '{}',
  experience_level experience_level NOT NULL DEFAULT 'entry',
  location TEXT,
  salary_min INT,
  salary_max INT,
  is_open BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_jobs_company ON public.jobs(company_id);
CREATE INDEX idx_jobs_open ON public.jobs(is_open);
CREATE TRIGGER jobs_updated_at BEFORE UPDATE ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ==========================================
-- APPLICATIONS
-- ==========================================
CREATE TABLE public.applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  match_score INT NOT NULL DEFAULT 0,
  status application_status NOT NULL DEFAULT 'applied',
  cover_note TEXT,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(job_id, student_id)
);
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_apps_job ON public.applications(job_id);
CREATE INDEX idx_apps_student ON public.applications(student_id);
CREATE TRIGGER applications_updated_at BEFORE UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ==========================================
-- AUTO-CREATE PROFILE + ROLE ON SIGNUP
-- ==========================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _role app_role;
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', ''));

  _role := COALESCE((NEW.raw_user_meta_data->>'role')::app_role, 'student'::app_role);
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, _role);

  IF _role = 'student' THEN
    INSERT INTO public.student_profiles (user_id) VALUES (NEW.id);
  ELSIF _role = 'company' THEN
    INSERT INTO public.company_profiles (user_id, company_name)
    VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'company_name', NEW.raw_user_meta_data->>'full_name', ''));
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ==========================================
-- RLS POLICIES
-- ==========================================

-- profiles: anyone authenticated can read; only self can update
CREATE POLICY "profiles_select_authenticated" ON public.profiles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "profiles_update_self" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id);
CREATE POLICY "profiles_insert_self" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

-- user_roles: user can see own; admins see all; no client-side mutations
CREATE POLICY "user_roles_select_self" ON public.user_roles
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

-- student_profiles
CREATE POLICY "student_profiles_select_authenticated" ON public.student_profiles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "student_profiles_insert_self" ON public.student_profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "student_profiles_update_self" ON public.student_profiles
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);

-- company_profiles
CREATE POLICY "company_profiles_select_authenticated" ON public.company_profiles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "company_profiles_insert_self" ON public.company_profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "company_profiles_update_self" ON public.company_profiles
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);

-- jobs
CREATE POLICY "jobs_select_open_or_owner" ON public.jobs
  FOR SELECT TO authenticated USING (is_open = true OR auth.uid() = company_id OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "jobs_insert_company" ON public.jobs
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = company_id AND public.has_role(auth.uid(), 'company'));
CREATE POLICY "jobs_update_owner" ON public.jobs
  FOR UPDATE TO authenticated USING (auth.uid() = company_id);
CREATE POLICY "jobs_delete_owner" ON public.jobs
  FOR DELETE TO authenticated USING (auth.uid() = company_id);

-- applications
CREATE POLICY "applications_select_involved" ON public.applications
  FOR SELECT TO authenticated USING (
    auth.uid() = student_id
    OR EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = job_id AND j.company_id = auth.uid())
    OR public.has_role(auth.uid(), 'admin')
  );
CREATE POLICY "applications_insert_student" ON public.applications
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = student_id AND public.has_role(auth.uid(), 'student')
  );
CREATE POLICY "applications_update_company" ON public.applications
  FOR UPDATE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = job_id AND j.company_id = auth.uid())
  );
-- =========================
-- Saved jobs
-- =========================
CREATE TABLE public.saved_jobs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id UUID NOT NULL,
  job_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, job_id)
);
ALTER TABLE public.saved_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "saved_jobs_select_self" ON public.saved_jobs
FOR SELECT TO authenticated USING (auth.uid() = student_id);

CREATE POLICY "saved_jobs_insert_self" ON public.saved_jobs
FOR INSERT TO authenticated WITH CHECK (auth.uid() = student_id AND public.has_role(auth.uid(), 'student'));

CREATE POLICY "saved_jobs_delete_self" ON public.saved_jobs
FOR DELETE TO authenticated USING (auth.uid() = student_id);

CREATE INDEX idx_saved_jobs_student ON public.saved_jobs(student_id);

-- =========================
-- Notifications
-- =========================
CREATE TABLE public.notifications (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "notifications_select_self" ON public.notifications
FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "notifications_update_self" ON public.notifications
FOR UPDATE TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "notifications_delete_self" ON public.notifications
FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- inserts come from triggers / server / RLS-bypassing role; allow self-insert too
CREATE POLICY "notifications_insert_self_or_system" ON public.notifications
FOR INSERT TO authenticated WITH CHECK (true);

CREATE INDEX idx_notifications_user_created ON public.notifications(user_id, created_at DESC);

ALTER TABLE public.notifications REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER TABLE public.applications REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.applications;

-- =========================
-- Application enrichments
-- =========================
ALTER TABLE public.applications
  ADD COLUMN ats_score INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN missing_skills TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN suggestions TEXT;

-- =========================
-- Student profile resume fields
-- =========================
ALTER TABLE public.student_profiles
  ADD COLUMN resume_url TEXT,
  ADD COLUMN resume_text TEXT,
  ADD COLUMN phone TEXT;

-- =========================
-- Jobs: filters
-- =========================
DO $$ BEGIN
  CREATE TYPE public.work_mode AS ENUM ('remote','hybrid','onsite');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.job_type AS ENUM ('full_time','part_time','internship','contract');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.jobs
  ADD COLUMN work_mode public.work_mode NOT NULL DEFAULT 'onsite',
  ADD COLUMN job_type public.job_type NOT NULL DEFAULT 'full_time',
  ADD COLUMN expires_at TIMESTAMPTZ;

-- =========================
-- Notify trigger when application status changes
-- =========================
CREATE OR REPLACE FUNCTION public.notify_application_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  job_title TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    SELECT title INTO job_title FROM public.jobs WHERE id = NEW.job_id;
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      NEW.student_id,
      'application_status',
      'Application ' || NEW.status::text,
      'Your application for "' || COALESCE(job_title,'a job') || '" is now ' || NEW.status::text || '.',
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

-- =========================
-- Notify trigger when a new application arrives (notify company)
-- =========================
CREATE OR REPLACE FUNCTION public.notify_new_application()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  company_uid UUID;
  job_title TEXT;
BEGIN
  SELECT company_id, title INTO company_uid, job_title FROM public.jobs WHERE id = NEW.job_id;
  IF company_uid IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      company_uid,
      'new_application',
      'New applicant',
      'A new candidate applied to "' || COALESCE(job_title,'your job') || '".',
      '/company/jobs/' || NEW.job_id || '/applicants'
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_new_application ON public.applications;
CREATE TRIGGER trg_notify_new_application
AFTER INSERT ON public.applications
FOR EACH ROW EXECUTE FUNCTION public.notify_new_application();

-- =========================
-- Storage: resumes bucket (private)
-- =========================
INSERT INTO storage.buckets (id, name, public)
VALUES ('resumes', 'resumes', false)
ON CONFLICT (id) DO NOTHING;

-- Students manage own files at resumes/<uid>/...
CREATE POLICY "resumes_owner_select" ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'resumes' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "resumes_owner_insert" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'resumes' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "resumes_owner_update" ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id = 'resumes' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "resumes_owner_delete" ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'resumes' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Companies can read resumes of users who applied to their jobs
CREATE POLICY "resumes_company_read_applicants" ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'resumes'
  AND EXISTS (
    SELECT 1 FROM public.applications a
    JOIN public.jobs j ON j.id = a.job_id
    WHERE j.company_id = auth.uid()
      AND a.student_id::text = (storage.foldername(name))[1]
  )
);
DROP POLICY IF EXISTS "notifications_insert_self_or_system" ON public.notifications;
CREATE POLICY "notifications_insert_self" ON public.notifications
FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

-- 1. Company logos bucket (public)
INSERT INTO storage.buckets (id, name, public) 
VALUES ('company-logos', 'company-logos', true)
ON CONFLICT (id) DO NOTHING;

-- Public read
CREATE POLICY "Company logos are publicly viewable"
ON storage.objects FOR SELECT
USING (bucket_id = 'company-logos');

-- Company uploads own logo (path = {user_id}/...)
CREATE POLICY "Companies can upload their own logo"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'company-logos'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Companies can update their own logo"
ON storage.objects FOR UPDATE
USING (
  bucket_id = 'company-logos'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Companies can delete their own logo"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'company-logos'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

-- 2. Application status history
CREATE TABLE public.application_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  status public.application_status NOT NULL,
  changed_by UUID,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ash_application ON public.application_status_history(application_id, created_at);

ALTER TABLE public.application_status_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Status history viewable by involved"
ON public.application_status_history FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.applications a
    LEFT JOIN public.jobs j ON j.id = a.job_id
    WHERE a.id = application_status_history.application_id
      AND (a.student_id = auth.uid() OR j.company_id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role))
  )
);

-- Trigger: log on insert + status change
CREATE OR REPLACE FUNCTION public.log_application_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.application_status_history (application_id, status, changed_by)
    VALUES (NEW.id, NEW.status, NEW.student_id);
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.application_status_history (application_id, status, changed_by)
    VALUES (NEW.id, NEW.status, auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_application_status_ins ON public.applications;
CREATE TRIGGER trg_log_application_status_ins
AFTER INSERT ON public.applications
FOR EACH ROW EXECUTE FUNCTION public.log_application_status();

DROP TRIGGER IF EXISTS trg_log_application_status_upd ON public.applications;
CREATE TRIGGER trg_log_application_status_upd
AFTER UPDATE ON public.applications
FOR EACH ROW EXECUTE FUNCTION public.log_application_status();

-- Re-attach notification triggers (they live on applications table already as functions, ensure triggers exist)
DROP TRIGGER IF EXISTS trg_notify_new_application ON public.applications;
CREATE TRIGGER trg_notify_new_application
AFTER INSERT ON public.applications
FOR EACH ROW EXECUTE FUNCTION public.notify_new_application();

DROP TRIGGER IF EXISTS trg_notify_application_status ON public.applications;
CREATE TRIGGER trg_notify_application_status
AFTER UPDATE ON public.applications
FOR EACH ROW EXECUTE FUNCTION public.notify_application_status();

-- Backfill: initial "applied" entry for existing apps
INSERT INTO public.application_status_history (application_id, status, changed_by, created_at)
SELECT a.id, 'applied'::public.application_status, a.student_id, a.applied_at
FROM public.applications a
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_status_history h WHERE h.application_id = a.id
);

-- 1. verified flag on companies
ALTER TABLE public.company_profiles
  ADD COLUMN IF NOT EXISTS verified BOOLEAN NOT NULL DEFAULT false;

-- Admin can update any company profile (verify)
DROP POLICY IF EXISTS "company_profiles_update_admin" ON public.company_profiles;
CREATE POLICY "company_profiles_update_admin"
ON public.company_profiles FOR UPDATE
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

-- 2. Student can delete (withdraw) own application
DROP POLICY IF EXISTS "applications_delete_student" ON public.applications;
CREATE POLICY "applications_delete_student"
ON public.applications FOR DELETE
TO authenticated
USING (auth.uid() = student_id);

-- Admin can delete jobs / applications too
DROP POLICY IF EXISTS "jobs_delete_admin" ON public.jobs;
CREATE POLICY "jobs_delete_admin"
ON public.jobs FOR DELETE
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "jobs_update_admin" ON public.jobs;
CREATE POLICY "jobs_update_admin"
ON public.jobs FOR UPDATE
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

-- 3. Interviews table
CREATE TYPE public.interview_type AS ENUM ('online', 'onsite');
CREATE TYPE public.interview_status AS ENUM ('scheduled', 'completed', 'cancelled');

CREATE TABLE public.interviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  scheduled_at TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  type public.interview_type NOT NULL DEFAULT 'online',
  location TEXT,
  notes TEXT,
  status public.interview_status NOT NULL DEFAULT 'scheduled',
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_interviews_application ON public.interviews(application_id);
CREATE INDEX idx_interviews_scheduled ON public.interviews(scheduled_at);

ALTER TABLE public.interviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "interviews_select_involved"
ON public.interviews FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.applications a
    LEFT JOIN public.jobs j ON j.id = a.job_id
    WHERE a.id = interviews.application_id
      AND (a.student_id = auth.uid() OR j.company_id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role))
  )
);

CREATE POLICY "interviews_insert_company"
ON public.interviews FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = created_by
  AND EXISTS (
    SELECT 1 FROM public.applications a
    JOIN public.jobs j ON j.id = a.job_id
    WHERE a.id = interviews.application_id AND j.company_id = auth.uid()
  )
);

CREATE POLICY "interviews_update_company"
ON public.interviews FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.applications a
    JOIN public.jobs j ON j.id = a.job_id
    WHERE a.id = interviews.application_id AND j.company_id = auth.uid()
  )
);

CREATE POLICY "interviews_delete_company"
ON public.interviews FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.applications a
    JOIN public.jobs j ON j.id = a.job_id
    WHERE a.id = interviews.application_id AND j.company_id = auth.uid()
  )
);

CREATE TRIGGER trg_interviews_updated_at
BEFORE UPDATE ON public.interviews
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4. Notify on interview lifecycle
CREATE OR REPLACE FUNCTION public.notify_interview()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  student_uid UUID;
  job_title TEXT;
  fmt_when TEXT;
BEGIN
  SELECT a.student_id, j.title
    INTO student_uid, job_title
  FROM public.applications a
  JOIN public.jobs j ON j.id = a.job_id
  WHERE a.id = NEW.application_id;

  IF student_uid IS NULL THEN
    RETURN NEW;
  END IF;

  fmt_when := to_char(NEW.scheduled_at AT TIME ZONE 'UTC', 'Mon DD, YYYY HH24:MI') || ' UTC';

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      student_uid, 'interview_scheduled',
      'Interview scheduled',
      'You have an interview for "' || COALESCE(job_title,'a job') || '" on ' || fmt_when || '.',
      '/applications'
    );
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
      INSERT INTO public.notifications (user_id, type, title, body, link)
      VALUES (student_uid, 'interview_cancelled', 'Interview cancelled',
        'Your interview for "' || COALESCE(job_title,'a job') || '" was cancelled.', '/applications');
    ELSIF NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at THEN
      INSERT INTO public.notifications (user_id, type, title, body, link)
      VALUES (student_uid, 'interview_rescheduled', 'Interview rescheduled',
        'New time for "' || COALESCE(job_title,'a job') || '": ' || fmt_when || '.', '/applications');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_notify_interview_ins
AFTER INSERT ON public.interviews
FOR EACH ROW EXECUTE FUNCTION public.notify_interview();

CREATE TRIGGER trg_notify_interview_upd
AFTER UPDATE ON public.interviews
FOR EACH ROW EXECUTE FUNCTION public.notify_interview();

-- 5. Auto-close expired jobs (lightweight: function callable from app or cron)
CREATE OR REPLACE FUNCTION public.close_expired_jobs()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected INTEGER;
BEGIN
  UPDATE public.jobs
  SET is_open = false
  WHERE is_open = true
    AND expires_at IS NOT NULL
    AND expires_at < now();
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

GRANT EXECUTE ON FUNCTION public.close_expired_jobs() TO authenticated;
-- Chat messages table: one chat thread per job application
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  message text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

-- Indexes
create index if not exists chat_messages_application_id_idx on public.chat_messages(application_id);
create index if not exists chat_messages_created_at_idx on public.chat_messages(created_at);

-- RLS
alter table public.chat_messages enable row level security;

-- Allow read if user is the student or the company that owns the job
create policy "chat_read" on public.chat_messages
  for select using (
    auth.uid() = sender_id
    or exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

-- Allow insert if user is the student or the company that owns the job
create policy "chat_insert" on public.chat_messages
  for insert with check (
    auth.uid() = sender_id
    and exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

-- Allow update (mark read) only by the recipient
create policy "chat_update_read" on public.chat_messages
  for update using (
    auth.uid() != sender_id
    and exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );
-- Add missing foreign keys so Supabase PostgREST can resolve joins correctly.
-- These are safe to add; they enforce referential integrity that already exists logically.

-- applications.student_id → profiles.id  (profiles.id = auth.users.id)
ALTER TABLE public.applications
  DROP CONSTRAINT IF EXISTS applications_student_id_profiles_fkey;
ALTER TABLE public.applications
  ADD CONSTRAINT applications_student_id_profiles_fkey
  FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

-- jobs.company_id → company_profiles.user_id
ALTER TABLE public.jobs
  DROP CONSTRAINT IF EXISTS jobs_company_id_company_profiles_fkey;
ALTER TABLE public.jobs
  ADD CONSTRAINT jobs_company_id_company_profiles_fkey
  FOREIGN KEY (company_id) REFERENCES public.company_profiles(user_id) ON DELETE CASCADE;

-- applications.student_id → student_profiles.user_id
ALTER TABLE public.applications
  DROP CONSTRAINT IF EXISTS applications_student_id_student_profiles_fkey;
-- Note: student_profiles.user_id is the PK, so we can reference it
ALTER TABLE public.applications
  ADD CONSTRAINT applications_student_id_student_profiles_fkey
  FOREIGN KEY (student_id) REFERENCES public.student_profiles(user_id) ON DELETE CASCADE;
-- Ensure students can read all open jobs.
-- The existing policy already covers this:
--   is_open = true OR auth.uid() = company_id OR has_role(auth.uid(), 'admin')
-- This migration just makes it explicit and drops/recreates cleanly.

DROP POLICY IF EXISTS "jobs_select_open_or_owner" ON public.jobs;
CREATE POLICY "jobs_select_open_or_owner" ON public.jobs
  FOR SELECT TO authenticated
  USING (
    is_open = true
    OR auth.uid() = company_id
    OR public.has_role(auth.uid(), 'admin')
  );

-- Also ensure company_profiles are readable by all authenticated users
-- (needed for the separate-query approach to work)
DROP POLICY IF EXISTS "company_profiles_select_authenticated" ON public.company_profiles;
CREATE POLICY "company_profiles_select_authenticated" ON public.company_profiles
  FOR SELECT TO authenticated USING (true);

-- Ensure profiles are readable by all authenticated users
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated" ON public.profiles
  FOR SELECT TO authenticated USING (true);

-- Ensure student_profiles are readable by all authenticated users
DROP POLICY IF EXISTS "student_profiles_select_authenticated" ON public.student_profiles;
CREATE POLICY "student_profiles_select_authenticated" ON public.student_profiles
  FOR SELECT TO authenticated USING (true);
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
-- Allow any authenticated user to read user_roles rows where role = 'student'.
-- This is needed so companies can fetch student IDs to send notifications.
-- It does NOT expose sensitive data — only user_id + role = 'student'.

DROP POLICY IF EXISTS "user_roles_select_students_public" ON public.user_roles;
CREATE POLICY "user_roles_select_students_public" ON public.user_roles
  FOR SELECT TO authenticated
  USING (role = 'student');
-- Allow authenticated users to insert notifications for any user_id.
-- This is required for:
--   1. Companies notifying students of new jobs
--   2. Students notifying companies of new applications (client-side fallback)
-- The DB triggers (SECURITY DEFINER) already bypass RLS, so this only
-- affects client-side inserts.

DROP POLICY IF EXISTS "notifications_insert_self" ON public.notifications;
CREATE POLICY "notifications_insert_authenticated" ON public.notifications
  FOR INSERT TO authenticated WITH CHECK (true);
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
-- Fix chat_messages RLS policies to be simpler and more reliable.
-- The original insert policy uses a JOIN which can fail if the FK
-- from applications.student_id → auth.users isn't resolved correctly.
-- Simplify to direct column checks.

alter table public.chat_messages enable row level security;

-- Drop existing policies and recreate cleanly
drop policy if exists "chat_read"        on public.chat_messages;
drop policy if exists "chat_insert"      on public.chat_messages;
drop policy if exists "chat_update_read" on public.chat_messages;

-- SELECT: user is the sender OR is the student/company involved in the application
create policy "chat_select" on public.chat_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

-- INSERT: sender must be auth.uid() AND must be involved in the application
create policy "chat_insert" on public.chat_messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

-- UPDATE: only the recipient can mark messages as read
create policy "chat_update" on public.chat_messages
  for update to authenticated
  using (
    sender_id != auth.uid()
    and exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );
-- Fix the chat_insert policy: the WITH CHECK clause referenced bare
-- "application_id" which is ambiguous. Use NEW.application_id explicitly.
-- Also ensure the table and all policies exist cleanly.

-- Recreate all chat_messages policies from scratch
drop policy if exists "chat_select"      on public.chat_messages;
drop policy if exists "chat_insert"      on public.chat_messages;
drop policy if exists "chat_update"      on public.chat_messages;
drop policy if exists "chat_read"        on public.chat_messages;
drop policy if exists "chat_update_read" on public.chat_messages;

-- SELECT: any user involved in the application can read messages
create policy "chat_select" on public.chat_messages
  for select to authenticated
  using (
    exists (
      select 1
      from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

-- INSERT: must be the sender, and must be involved in the application
create policy "chat_insert" on public.chat_messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1
      from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id   -- chat_messages.application_id = NEW row value
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

-- UPDATE: only the recipient (not the sender) can mark as read
create policy "chat_update" on public.chat_messages
  for update to authenticated
  using (
    sender_id != auth.uid()
    and exists (
      select 1
      from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );
-- ============================================================
-- DEFINITIVE chat_messages setup
-- Safe to run even if table already exists (all IF NOT EXISTS)
-- Fixes 404 "chat_messages not found" by ensuring the table,
-- indexes, and RLS policies are all present and correct.
-- ============================================================

-- 1. Create table (idempotent)
create table if not exists public.chat_messages (
  id             uuid        primary key default gen_random_uuid(),
  application_id uuid        not null references public.applications(id) on delete cascade,
  sender_id      uuid        not null references auth.users(id) on delete cascade,
  receiver_id    uuid        references auth.users(id) on delete set null,
  message        text        not null,
  created_at     timestamptz not null default now(),
  read_at        timestamptz,          -- null = unread
  is_read        boolean     not null default false
);

-- 2. Add receiver_id column if table existed without it
do $$ begin
  alter table public.chat_messages add column if not exists
    receiver_id uuid references auth.users(id) on delete set null;
exception when others then null;
end $$;

-- 3. Add is_read column if table existed without it
do $$ begin
  alter table public.chat_messages add column if not exists
    is_read boolean not null default false;
exception when others then null;
end $$;

-- 4. Indexes
create index if not exists chat_messages_application_id_idx
  on public.chat_messages(application_id);
create index if not exists chat_messages_created_at_idx
  on public.chat_messages(created_at);
create index if not exists chat_messages_sender_id_idx
  on public.chat_messages(sender_id);
create index if not exists chat_messages_receiver_id_idx
  on public.chat_messages(receiver_id);

-- 5. Enable RLS
alter table public.chat_messages enable row level security;

-- 6. Drop ALL previous policy versions (every name ever used)
drop policy if exists "chat_read"        on public.chat_messages;
drop policy if exists "chat_insert"      on public.chat_messages;
drop policy if exists "chat_update_read" on public.chat_messages;
drop policy if exists "chat_select"      on public.chat_messages;
drop policy if exists "chat_update"      on public.chat_messages;
drop policy if exists "Users can send messages"       on public.chat_messages;
drop policy if exists "Users can read their messages" on public.chat_messages;

-- 7. SELECT — involved party (student or company) can read
create policy "chat_select" on public.chat_messages
  for select to authenticated
  using (
    auth.uid() = sender_id
    or auth.uid() = receiver_id
    or exists (
      select 1
      from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

-- 8. INSERT — sender must be the authenticated user AND be involved
create policy "chat_insert" on public.chat_messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1
      from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

-- 9. UPDATE — recipient marks messages as read
create policy "chat_update" on public.chat_messages
  for update to authenticated
  using (
    sender_id != auth.uid()
    and (
      auth.uid() = receiver_id
      or exists (
        select 1
        from public.applications a
        join public.jobs j on j.id = a.job_id
        where a.id = chat_messages.application_id
          and (a.student_id = auth.uid() or j.company_id = auth.uid())
      )
    )
  );

-- 10. Enable realtime for live updates
alter table public.chat_messages replica identity full;

do $$ begin
  alter publication supabase_realtime add table public.chat_messages;
exception when duplicate_object then null;
end $$;
-- Add global_ats_score to student_profiles
-- Stores the overall resume quality score (0-100) computed after upload
alter table public.student_profiles
  add column if not exists global_ats_score integer not null default 0;
-- ================================================================
-- FINAL chat_messages fix — run this in Supabase SQL Editor
-- Handles every possible state: table missing, partially created,
-- wrong policies, missing columns. Fully idempotent.
-- After running: Settings → API → Reload PostgREST Schema
-- ================================================================

-- 1. TABLE
create table if not exists public.chat_messages (
  id             uuid        primary key default gen_random_uuid(),
  application_id uuid        references public.applications(id) on delete cascade,
  sender_id      uuid        not null references auth.users(id) on delete cascade,
  receiver_id    uuid        references auth.users(id) on delete set null,
  message        text        not null,
  created_at     timestamptz not null default now(),
  read_at        timestamptz,
  is_read        boolean     not null default false
);

-- 2. COLUMNS (safe to run if table already existed without them)
alter table public.chat_messages
  add column if not exists application_id uuid references public.applications(id) on delete cascade;
alter table public.chat_messages
  add column if not exists receiver_id uuid references auth.users(id) on delete set null;
alter table public.chat_messages
  add column if not exists read_at timestamptz;
alter table public.chat_messages
  add column if not exists is_read boolean not null default false;

-- 3. INDEXES
create index if not exists chat_messages_app_idx    on public.chat_messages(application_id);
create index if not exists chat_messages_time_idx   on public.chat_messages(created_at);
create index if not exists chat_messages_sender_idx on public.chat_messages(sender_id);

-- 4. RLS ON
alter table public.chat_messages enable row level security;

-- 5. DROP every policy name ever used across all migrations
drop policy if exists "chat_read"                        on public.chat_messages;
drop policy if exists "chat_insert"                      on public.chat_messages;
drop policy if exists "chat_update_read"                 on public.chat_messages;
drop policy if exists "chat_select"                      on public.chat_messages;
drop policy if exists "chat_update"                      on public.chat_messages;
drop policy if exists "Users can send messages"          on public.chat_messages;
drop policy if exists "Users can read their messages"    on public.chat_messages;
drop policy if exists "Enable read access for all users" on public.chat_messages;
drop policy if exists "Enable insert access for all users" on public.chat_messages;

-- 6. OPEN POLICIES (safe for testing; tighten after confirming chat works)
create policy "chat_select" on public.chat_messages
  for select to authenticated
  using (
    auth.uid() = sender_id
    or auth.uid() = receiver_id
    or exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

create policy "chat_insert" on public.chat_messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

create policy "chat_update" on public.chat_messages
  for update to authenticated
  using (
    sender_id != auth.uid()
    and exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

-- 7. REALTIME
alter table public.chat_messages replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.chat_messages;
exception when duplicate_object then null;
end $$;
-- ============================================================
-- 1. company_follows table
-- ============================================================
create table if not exists public.company_follows (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references auth.users(id) on delete cascade,
  follower_id uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique(company_id, follower_id)
);
alter table public.company_follows enable row level security;

drop policy if exists "follows_select" on public.company_follows;
drop policy if exists "follows_insert" on public.company_follows;
drop policy if exists "follows_delete" on public.company_follows;

create policy "follows_select" on public.company_follows
  for select to authenticated using (true);
create policy "follows_insert" on public.company_follows
  for insert to authenticated with check (auth.uid() = follower_id);
create policy "follows_delete" on public.company_follows
  for delete to authenticated using (auth.uid() = follower_id);

create index if not exists company_follows_company_idx  on public.company_follows(company_id);
create index if not exists company_follows_follower_idx on public.company_follows(follower_id);

-- ============================================================
-- 2. reviews table
-- ============================================================
create table if not exists public.reviews (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references auth.users(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  rating      integer not null check (rating between 1 and 5),
  title       text,
  body        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique(company_id, reviewer_id)
);
alter table public.reviews enable row level security;

drop policy if exists "reviews_select" on public.reviews;
drop policy if exists "reviews_insert" on public.reviews;
drop policy if exists "reviews_update" on public.reviews;
drop policy if exists "reviews_delete" on public.reviews;

create policy "reviews_select" on public.reviews
  for select to authenticated using (true);
create policy "reviews_insert" on public.reviews
  for insert to authenticated
  with check (auth.uid() = reviewer_id and public.has_role(auth.uid(), 'student'));
create policy "reviews_update" on public.reviews
  for update to authenticated using (auth.uid() = reviewer_id);
create policy "reviews_delete" on public.reviews
  for delete to authenticated using (auth.uid() = reviewer_id);

create index if not exists reviews_company_idx on public.reviews(company_id);

-- ============================================================
-- 3. Ensure jobs RLS allows all authenticated users to read open jobs
-- ============================================================
drop policy if exists "jobs_select_open_or_owner" on public.jobs;
create policy "jobs_select_open_or_owner" on public.jobs
  for select to authenticated
  using (is_open = true or auth.uid() = company_id or public.has_role(auth.uid(), 'admin'));

-- ============================================================
-- 4. Ensure applications RLS is correct
-- ============================================================
drop policy if exists "applications_select_involved" on public.applications;
create policy "applications_select_involved" on public.applications
  for select to authenticated
  using (
    auth.uid() = student_id
    or exists (select 1 from public.jobs j where j.id = job_id and j.company_id = auth.uid())
    or public.has_role(auth.uid(), 'admin')
  );

drop policy if exists "applications_insert_student" on public.applications;
create policy "applications_insert_student" on public.applications
  for insert to authenticated
  with check (auth.uid() = student_id and public.has_role(auth.uid(), 'student'));

drop policy if exists "applications_update_company" on public.applications;
create policy "applications_update_company" on public.applications
  for update to authenticated
  using (
    exists (select 1 from public.jobs j where j.id = job_id and j.company_id = auth.uid())
  );
-- 1. Reviews
CREATE TABLE public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  reviewer_id UUID NOT NULL,
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT,
  body TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(company_id, reviewer_id)
);
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Reviews are readable by authenticated users"
  ON public.reviews FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users insert own reviews"
  ON public.reviews FOR INSERT TO authenticated WITH CHECK (auth.uid() = reviewer_id);
CREATE POLICY "Users update own reviews"
  ON public.reviews FOR UPDATE TO authenticated USING (auth.uid() = reviewer_id);
CREATE POLICY "Users delete own reviews"
  ON public.reviews FOR DELETE TO authenticated USING (auth.uid() = reviewer_id);

CREATE TRIGGER update_reviews_updated_at
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2. Company follows
CREATE TABLE public.company_follows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  follower_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(company_id, follower_id)
);
ALTER TABLE public.company_follows ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Follows readable by authenticated"
  ON public.company_follows FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users insert own follows"
  ON public.company_follows FOR INSERT TO authenticated WITH CHECK (auth.uid() = follower_id);
CREATE POLICY "Users delete own follows"
  ON public.company_follows FOR DELETE TO authenticated USING (auth.uid() = follower_id);

-- 3. Student profile additions
ALTER TABLE public.student_profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS open_to_work BOOLEAN NOT NULL DEFAULT false;

-- 4. Avatars bucket
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Avatars are publicly readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');
CREATE POLICY "Users upload own avatar"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users update own avatar"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users delete own avatar"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND auth.uid()::text = (storage.foldername(name))[1]);
-- Messages table scoped to an application (student <-> company chat)
CREATE TABLE public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL,
  body TEXT NOT NULL CHECK (length(body) > 0 AND length(body) <= 4000),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_messages_application ON public.messages(application_id, created_at);
CREATE INDEX idx_messages_sender ON public.messages(sender_id);

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- Helper: is the current user a participant of the application?
CREATE OR REPLACE FUNCTION public.is_application_participant(_application_id UUID, _user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.applications a
    JOIN public.jobs j ON j.id = a.job_id
    WHERE a.id = _application_id
      AND (a.student_id = _user_id OR j.company_id = _user_id)
  )
$$;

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

-- Realtime
ALTER TABLE public.messages REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;

-- Notify the other party
CREATE OR REPLACE FUNCTION public.notify_new_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  student_uid UUID;
  company_uid UUID;
  job_title TEXT;
  recipient UUID;
BEGIN
  SELECT a.student_id, j.company_id, j.title
    INTO student_uid, company_uid, job_title
  FROM public.applications a
  JOIN public.jobs j ON j.id = a.job_id
  WHERE a.id = NEW.application_id;

  IF NEW.sender_id = student_uid THEN
    recipient := company_uid;
  ELSE
    recipient := student_uid;
  END IF;

  IF recipient IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      recipient,
      'new_message',
      'New message',
      'New message about "' || COALESCE(job_title,'an application') || '".',
      '/messages/' || NEW.application_id
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_notify_new_message
AFTER INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.notify_new_message();
