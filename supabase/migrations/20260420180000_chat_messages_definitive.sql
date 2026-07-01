-- ============================================================
-- DEFINITIVE chat_messages setup
-- Safe to run even if table already exists (all IF NOT EXISTS)
-- Fixes 404 "chat_messages not found" by ensuring the table,
-- indexes, and RLS policies are all present and correct.
-- ============================================================

-- 1. Create table (idempotent)
create table if not exists public.chat_messages (
  id             uuid        primary key default gen_random_uuid(),
  application_id uuid        not null references public.applications(id) on delete cascade,
  sender_id      uuid        not null references auth.users(id) on delete cascade,
  receiver_id    uuid        references auth.users(id) on delete set null,
  message        text        not null,
  created_at     timestamptz not null default now(),
  read_at        timestamptz,          -- null = unread
  is_read        boolean     not null default false
);

-- 2. Add receiver_id column if table existed without it
do $$ begin
  alter table public.chat_messages add column if not exists
    receiver_id uuid references auth.users(id) on delete set null;
exception when others then null;
end $$;

-- 3. Add is_read column if table existed without it
do $$ begin
  alter table public.chat_messages add column if not exists
    is_read boolean not null default false;
exception when others then null;
end $$;

-- 4. Indexes
create index if not exists chat_messages_application_id_idx
  on public.chat_messages(application_id);
create index if not exists chat_messages_created_at_idx
  on public.chat_messages(created_at);
create index if not exists chat_messages_sender_id_idx
  on public.chat_messages(sender_id);
create index if not exists chat_messages_receiver_id_idx
  on public.chat_messages(receiver_id);

-- 5. Enable RLS
alter table public.chat_messages enable row level security;

-- 6. Drop ALL previous policy versions (every name ever used)
drop policy if exists "chat_read"        on public.chat_messages;
drop policy if exists "chat_insert"      on public.chat_messages;
drop policy if exists "chat_update_read" on public.chat_messages;
drop policy if exists "chat_select"      on public.chat_messages;
drop policy if exists "chat_update"      on public.chat_messages;
drop policy if exists "Users can send messages"       on public.chat_messages;
drop policy if exists "Users can read their messages" on public.chat_messages;

-- 7. SELECT — involved party (student or company) can read
create policy "chat_select" on public.chat_messages
  for select to authenticated
  using (
    auth.uid() = sender_id
    or auth.uid() = receiver_id
    or exists (
      select 1
      from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

-- 8. INSERT — sender must be the authenticated user AND be involved
create policy "chat_insert" on public.chat_messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1
      from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

-- 9. UPDATE — recipient marks messages as read
create policy "chat_update" on public.chat_messages
  for update to authenticated
  using (
    sender_id != auth.uid()
    and (
      auth.uid() = receiver_id
      or exists (
        select 1
        from public.applications a
        join public.jobs j on j.id = a.job_id
        where a.id = chat_messages.application_id
          and (a.student_id = auth.uid() or j.company_id = auth.uid())
      )
    )
  );

-- 10. Enable realtime for live updates
alter table public.chat_messages replica identity full;

do $$ begin
  alter publication supabase_realtime add table public.chat_messages;
exception when duplicate_object then null;
end $$;
