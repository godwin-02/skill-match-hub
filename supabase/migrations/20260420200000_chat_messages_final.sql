-- ================================================================
-- FINAL chat_messages fix — run this in Supabase SQL Editor
-- Handles every possible state: table missing, partially created,
-- wrong policies, missing columns. Fully idempotent.
-- After running: Settings → API → Reload PostgREST Schema
-- ================================================================

-- 1. TABLE
create table if not exists public.chat_messages (
  id             uuid        primary key default gen_random_uuid(),
  application_id uuid        references public.applications(id) on delete cascade,
  sender_id      uuid        not null references auth.users(id) on delete cascade,
  receiver_id    uuid        references auth.users(id) on delete set null,
  message        text        not null,
  created_at     timestamptz not null default now(),
  read_at        timestamptz,
  is_read        boolean     not null default false
);

-- 2. COLUMNS (safe to run if table already existed without them)
alter table public.chat_messages
  add column if not exists application_id uuid references public.applications(id) on delete cascade;
alter table public.chat_messages
  add column if not exists receiver_id uuid references auth.users(id) on delete set null;
alter table public.chat_messages
  add column if not exists read_at timestamptz;
alter table public.chat_messages
  add column if not exists is_read boolean not null default false;

-- 3. INDEXES
create index if not exists chat_messages_app_idx    on public.chat_messages(application_id);
create index if not exists chat_messages_time_idx   on public.chat_messages(created_at);
create index if not exists chat_messages_sender_idx on public.chat_messages(sender_id);

-- 4. RLS ON
alter table public.chat_messages enable row level security;

-- 5. DROP every policy name ever used across all migrations
drop policy if exists "chat_read"                        on public.chat_messages;
drop policy if exists "chat_insert"                      on public.chat_messages;
drop policy if exists "chat_update_read"                 on public.chat_messages;
drop policy if exists "chat_select"                      on public.chat_messages;
drop policy if exists "chat_update"                      on public.chat_messages;
drop policy if exists "Users can send messages"          on public.chat_messages;
drop policy if exists "Users can read their messages"    on public.chat_messages;
drop policy if exists "Enable read access for all users" on public.chat_messages;
drop policy if exists "Enable insert access for all users" on public.chat_messages;

-- 6. OPEN POLICIES (safe for testing; tighten after confirming chat works)
create policy "chat_select" on public.chat_messages
  for select to authenticated
  using (
    auth.uid() = sender_id
    or auth.uid() = receiver_id
    or exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

create policy "chat_insert" on public.chat_messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.id = chat_messages.application_id
        and (a.student_id = auth.uid() or j.company_id = auth.uid())
    )
  );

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

-- 7. REALTIME
alter table public.chat_messages replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.chat_messages;
exception when duplicate_object then null;
end $$;
