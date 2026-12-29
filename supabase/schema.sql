-- PATHCHECK Supabase schema
-- Run in Supabase SQL Editor. All tables enforce per-user Row Level Security.

create extension if not exists pgcrypto;
create extension if not exists vector;

create table if not exists public.journal_entries (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null,
  entry_time text default '09:00',
  title text not null,
  summary text,
  transcript text not null default '',
  activities jsonb not null default '[]'::jsonb,
  unfinished_tasks jsonb not null default '[]'::jsonb,
  ideas jsonb not null default '[]'::jsonb,
  decisions jsonb not null default '[]'::jsonb,
  commitments jsonb not null default '[]'::jsonb,
  tags jsonb not null default '[]'::jsonb,
  source text default 'voice',
  duration_sec integer,
  audio_path text,
  embedding vector(1536),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.tasks (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  source_entry_id text,
  title text not null,
  notes text default '',
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  completed boolean not null default false,
  due_date date,
  estimate text default '',
  impact text default '',
  category text default 'Personal',
  postponements integer not null default 0,
  completed_at date,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.reminders (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  reminder_date date not null,
  reminder_time text default '09:00',
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  context text default '',
  completed boolean not null default false,
  push_subscription jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.roadmap_goals (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text default '',
  tier text not null check (tier in ('now', 'week', 'month', 'quarter', 'long')),
  timeframe text default '',
  progress integer not null default 0 check (progress between 0 and 100),
  target_date date,
  category text default 'Personal',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.chat_messages (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.priority_decisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  winner_option jsonb not null,
  loser_option jsonb not null,
  decided_at timestamptz not null default now()
);

alter table public.journal_entries enable row level security;
alter table public.tasks enable row level security;
alter table public.reminders enable row level security;
alter table public.roadmap_goals enable row level security;
alter table public.chat_messages enable row level security;
alter table public.user_settings enable row level security;
alter table public.priority_decisions enable row level security;

do $$
declare t text;
begin
  foreach t in array array[
    'journal_entries', 'tasks', 'reminders', 'roadmap_goals',
    'chat_messages', 'user_settings', 'priority_decisions'
  ] loop
    execute format('drop policy if exists "own_rows_select" on public.%I', t);
    execute format('drop policy if exists "own_rows_insert" on public.%I', t);
    execute format('drop policy if exists "own_rows_update" on public.%I', t);
    execute format('drop policy if exists "own_rows_delete" on public.%I', t);
    execute format('create policy "own_rows_select" on public.%I for select using (auth.uid() = user_id)', t);
    execute format('create policy "own_rows_insert" on public.%I for insert with check (auth.uid() = user_id)', t);
    execute format('create policy "own_rows_update" on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('create policy "own_rows_delete" on public.%I for delete using (auth.uid() = user_id)', t);
  end loop;
end $$;

-- Private bucket for original voice recordings (store audio_path on journal_entries).
insert into storage.buckets (id, name, public)
values ('voice-notes', 'voice-notes', false)
on conflict (id) do nothing;

drop policy if exists "voice_notes_select_own" on storage.objects;
drop policy if exists "voice_notes_insert_own" on storage.objects;
drop policy if exists "voice_notes_delete_own" on storage.objects;
create policy "voice_notes_select_own" on storage.objects for select
  using (bucket_id = 'voice-notes' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "voice_notes_insert_own" on storage.objects for insert
  with check (bucket_id = 'voice-notes' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "voice_notes_delete_own" on storage.objects for delete
  using (bucket_id = 'voice-notes' and auth.uid()::text = (storage.foldername(name))[1]);
