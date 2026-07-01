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
