-- Optional cloud sync for Elioscope Web accounts: each signed-in player gets one
-- private row in `public.user_workspaces` protected by strict RLS (`auth.uid() = user_id`).
-- Players who do not sign in keep working 100% locally in IndexedDB.

begin;

create table if not exists public.user_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  -- Validated as a JSON object and capped at 2 MB to prevent storage abuse.
  workspace jsonb not null check (
    jsonb_typeof(workspace) = 'object' and pg_column_size(workspace) <= 2097152
  ),
  updated_at timestamptz not null default now()
);

alter table public.user_workspaces enable row level security;
revoke all on public.user_workspaces from anon, authenticated;
grant select, insert, update, delete on public.user_workspaces to authenticated;

create policy "users read own workspace" on public.user_workspaces
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "users insert own workspace" on public.user_workspaces
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "users update own workspace" on public.user_workspaces
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "users delete own workspace" on public.user_workspaces
  for delete to authenticated
  using ((select auth.uid()) = user_id);

commit;
