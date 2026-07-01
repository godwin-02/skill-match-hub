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
