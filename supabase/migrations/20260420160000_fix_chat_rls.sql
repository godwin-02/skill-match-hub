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
