-- Lapang Cloud-Ready Postgres Schema (Supabase)
-- Matches src/lib/storage/types.ts 1:1 (whole-jsonb documents + rev optimistic concurrency + owner RLS).
-- Unused in v1 local-first mode; run this file in Supabase SQL Editor whenever you enable cloud sync.

create table if not exists public.timetables (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null check (octet_length(data::text) <= 102400),
  rev integer not null default 1 check (rev >= 1),
  updated_at timestamptz not null default now()
);

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  data jsonb not null check (octet_length(data::text) <= 204800),
  rev integer not null default 1 check (rev >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists plans_user_updated_idx
  on public.plans (user_id, updated_at desc);

-- Enforce max 20 plans per user
create or replace function public.enforce_plans_limit()
returns trigger
language plpgsql
as $$
begin
  if (select count(*) from public.plans where user_id = new.user_id) >= 20 then
    raise exception 'Maximum of 20 active plans per user reached';
  end if;
  return new;
end;
$$;

drop trigger if exists plans_limit on public.plans;
create trigger plans_limit
  before insert on public.plans
  for each row execute function public.enforce_plans_limit();

create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  model text not null,
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_user_created_idx
  on public.ai_usage (user_id, created_at desc);

-- Enable strict Row Level Security
alter table public.timetables enable row level security;
alter table public.plans enable row level security;
alter table public.ai_usage enable row level security;

revoke all on public.timetables from anon;
revoke all on public.plans from anon;
revoke all on public.ai_usage from anon;

create policy "timetables_owner_all" on public.timetables
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "plans_owner_all" on public.plans
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "ai_usage_owner_select" on public.ai_usage
  for select to authenticated
  using (auth.uid() = user_id);

create policy "ai_usage_owner_insert" on public.ai_usage
  for insert to authenticated
  with check (auth.uid() = user_id);
