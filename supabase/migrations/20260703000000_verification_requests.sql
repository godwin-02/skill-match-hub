-- Company verification requests table
-- Allows recruiters to self-request verification; admins review and approve/reject.

CREATE TABLE IF NOT EXISTS public.company_verification_requests (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at  TIMESTAMPTZ,
  reviewer_id  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  notes        TEXT,
  UNIQUE(company_id, status) -- prevents duplicate pending per company (partial, handled in app too)
);

CREATE INDEX IF NOT EXISTS idx_cvr_company ON public.company_verification_requests(company_id);
CREATE INDEX IF NOT EXISTS idx_cvr_status  ON public.company_verification_requests(status);

ALTER TABLE public.company_verification_requests ENABLE ROW LEVEL SECURITY;

-- Companies can INSERT and SELECT their own requests
CREATE POLICY "cvr_select_own" ON public.company_verification_requests
  FOR SELECT TO authenticated
  USING (auth.uid() = company_id OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "cvr_insert_own" ON public.company_verification_requests
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = company_id AND public.has_role(auth.uid(), 'company'));

-- Only admins can UPDATE (approve/reject)
CREATE POLICY "cvr_update_admin" ON public.company_verification_requests
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Add approved_at column to company_profiles if not present
ALTER TABLE public.company_profiles
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
