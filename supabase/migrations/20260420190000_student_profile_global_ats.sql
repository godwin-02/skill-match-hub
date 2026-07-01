-- Add global_ats_score to student_profiles
-- Stores the overall resume quality score (0-100) computed after upload
alter table public.student_profiles
  add column if not exists global_ats_score integer not null default 0;
