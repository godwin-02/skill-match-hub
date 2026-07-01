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
