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
