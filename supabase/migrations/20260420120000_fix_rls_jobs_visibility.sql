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
