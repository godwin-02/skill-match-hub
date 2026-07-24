-- Migration: Platform Evolution Schema (Task 1.1)
-- Adds new columns to existing tables and new enum value

-- ── messages: attachment columns ─────────────────────────────────────────────
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS attachment_url TEXT,
  ADD COLUMN IF NOT EXISTS attachment_name TEXT,
  ADD COLUMN IF NOT EXISTS attachment_size INT;

-- ── application_status enum: add withdrawn ───────────────────────────────────
ALTER TYPE public.application_status ADD VALUE IF NOT EXISTS 'withdrawn';

-- ── company_profiles: verification & recruiter status ────────────────────────
ALTER TABLE public.company_profiles
  ADD COLUMN IF NOT EXISTS recruiter_status TEXT NOT NULL DEFAULT 'approved'
    CHECK (recruiter_status IN ('pending','approved','rejected','suspended'));
-- NOTE: verified column already exists per current types.ts

-- ── student_profiles: new columns (most already exist per current types.ts) ──
-- phone, resume_url, resume_text, avatar_url, open_to_work already exist
ALTER TABLE public.student_profiles
  ADD COLUMN IF NOT EXISTS global_ats_score INT;
