-- Migration: Platform Evolution New Tables (Task 1.2)
-- Creates new tables with RLS enabled

-- ── saved_searches ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.saved_searches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  filters JSONB NOT NULL DEFAULT '{}',
  label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.saved_searches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "saved_searches_owner" ON public.saved_searches;
CREATE POLICY "saved_searches_owner" ON public.saved_searches
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ── portfolio_links ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.portfolio_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  label TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.portfolio_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "portfolio_links_owner" ON public.portfolio_links;
CREATE POLICY "portfolio_links_owner" ON public.portfolio_links
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "portfolio_links_public_read" ON public.portfolio_links;
CREATE POLICY "portfolio_links_public_read" ON public.portfolio_links
  FOR SELECT USING (true);

-- ── work_experience ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.work_experience (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  company_name TEXT NOT NULL,
  job_title TEXT NOT NULL,
  start_month INT NOT NULL CHECK (start_month BETWEEN 1 AND 12),
  start_year INT NOT NULL,
  end_month INT CHECK (end_month BETWEEN 1 AND 12),
  end_year INT,
  is_current BOOLEAN NOT NULL DEFAULT false,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.work_experience ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "work_experience_owner" ON public.work_experience;
CREATE POLICY "work_experience_owner" ON public.work_experience
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "work_experience_public_read" ON public.work_experience;
CREATE POLICY "work_experience_public_read" ON public.work_experience
  FOR SELECT USING (true);

-- ── certifications ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.certifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  issuing_org TEXT NOT NULL,
  issue_month INT NOT NULL CHECK (issue_month BETWEEN 1 AND 12),
  issue_year INT NOT NULL,
  expiry_month INT CHECK (expiry_month BETWEEN 1 AND 12),
  expiry_year INT,
  credential_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.certifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "certifications_owner" ON public.certifications;
CREATE POLICY "certifications_owner" ON public.certifications
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "certifications_public_read" ON public.certifications;
CREATE POLICY "certifications_public_read" ON public.certifications
  FOR SELECT USING (true);

-- ── student_skills ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.student_skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  skill_name TEXT NOT NULL,
  proficiency TEXT NOT NULL CHECK (proficiency IN ('beginner','intermediate','advanced','expert')),
  sort_order INT NOT NULL DEFAULT 0,
  UNIQUE(user_id, skill_name)
);
ALTER TABLE public.student_skills ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "student_skills_owner" ON public.student_skills;
CREATE POLICY "student_skills_owner" ON public.student_skills
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "student_skills_public_read" ON public.student_skills;
CREATE POLICY "student_skills_public_read" ON public.student_skills
  FOR SELECT USING (true);

-- ── recruiter_notes ───────────────────────────────────────────────────────────
-- Access: only the company user who owns the job associated with the application
CREATE TABLE IF NOT EXISTS public.recruiter_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.recruiter_notes ENABLE ROW LEVEL SECURITY;

-- Policy: allow access only if the author is the company that owns the job
DROP POLICY IF EXISTS "recruiter_notes_company_owner" ON public.recruiter_notes;
CREATE POLICY "recruiter_notes_company_owner" ON public.recruiter_notes
  USING (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.applications a
      JOIN public.jobs j ON j.id = a.job_id
      WHERE a.id = recruiter_notes.application_id
        AND j.company_id = auth.uid()
    )
  )
  WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.applications a
      JOIN public.jobs j ON j.id = a.job_id
      WHERE a.id = recruiter_notes.application_id
        AND j.company_id = auth.uid()
    )
  );

-- ── company_verification_requests ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.company_verification_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ
);
ALTER TABLE public.company_verification_requests ENABLE ROW LEVEL SECURITY;

-- Company can read/insert their own requests; admins via service role
DROP POLICY IF EXISTS "verification_requests_company_read" ON public.company_verification_requests;
CREATE POLICY "verification_requests_company_read" ON public.company_verification_requests
  FOR SELECT USING (company_id = auth.uid());

DROP POLICY IF EXISTS "verification_requests_company_insert" ON public.company_verification_requests;
CREATE POLICY "verification_requests_company_insert" ON public.company_verification_requests
  FOR INSERT WITH CHECK (
    company_id = auth.uid()
    AND NOT EXISTS (
      SELECT 1 FROM public.company_verification_requests cvr
      WHERE cvr.company_id = auth.uid() AND cvr.status = 'pending'
    )
  );
