-- Star Desk database setup.
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- It is safe to run more than once.

-- 1. One table holds every item (tasks now; more modules later).
create table if not exists public.records (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default now()
);
create index if not exists records_user_synced on public.records (user_id, synced_at);

-- 2. Only you can see and change your own rows.
alter table public.records enable row level security;
drop policy if exists "records: read own" on public.records;
drop policy if exists "records: add own" on public.records;
drop policy if exists "records: change own" on public.records;
create policy "records: read own" on public.records for select to authenticated using (auth.uid() = user_id);
create policy "records: add own" on public.records for insert to authenticated with check (auth.uid() = user_id);
create policy "records: change own" on public.records for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- (No delete rule: deleting in the app marks the row as deleted so every device hears about it.)

-- 3. Keep the newest edit and stamp when the server saw it.
create or replace function public.records_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.updated_at < old.updated_at then
      return null; -- an older copy arrived late; keep the newer one
    end if;
    new.user_id := old.user_id;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists records_stamp on public.records;
create trigger records_stamp before insert or update on public.records
  for each row execute function public.records_stamp();

-- 4. Live updates between phone and laptop.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'records') then
    alter publication supabase_realtime add table public.records;
  end if;
end $$;

-- 5. Phone alerts while the app is closed.
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  subscription jsonb not null,
  device text,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "push: manage own" on public.push_subscriptions;
create policy "push: manage own" on public.push_subscriptions for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.reminder_log (
  record_id uuid not null,
  remind_at timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (record_id, remind_at)
);
alter table public.reminder_log enable row level security; -- no rules: only the server can use it

create or replace function public.due_reminders()
returns table (id uuid, user_id uuid, title text, notes text, remind_at timestamptz)
language sql security definer set search_path = public as $$
  select r.id, r.user_id, r.data->>'title', r.data->>'notes', (r.data->>'remind_at')::timestamptz
  from records r
  where r.kind = 'task'
    and not r.deleted
    and coalesce((r.data->>'done')::boolean, false) = false
    and coalesce(r.data->>'remind_at', '') <> ''
    and (r.data->>'remind_at')::timestamptz <= now()
    and (r.data->>'remind_at')::timestamptz > now() - interval '1 day'
    and not exists (
      select 1 from reminder_log l
      where l.record_id = r.id and l.remind_at = (r.data->>'remind_at')::timestamptz
    );
$$;
revoke execute on function public.due_reminders() from public, anon, authenticated;

-- 6. Who may reach each table through the app's connection.
--    (New projects no longer grant this automatically.)
revoke all on public.records, public.push_subscriptions, public.reminder_log from anon;
revoke all on public.reminder_log from authenticated;
grant select, insert, update on public.records to authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant all on public.records, public.push_subscriptions, public.reminder_log to service_role;
grant execute on function public.due_reminders() to service_role;

-- 7. Sanction letters and other documents (Facilities and Term loans).
--    A private folder of files: each file sits under your own user id, up to 20 MB,
--    and only you can open, add or remove your files.
insert into storage.buckets (id, name, public, file_size_limit)
values ('docs', 'docs', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = 20971520;

drop policy if exists docs_select_own on storage.objects;
drop policy if exists docs_insert_own on storage.objects;
drop policy if exists docs_update_own on storage.objects;
drop policy if exists docs_delete_own on storage.objects;
create policy docs_select_own on storage.objects for select to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy docs_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy docs_update_own on storage.objects for update to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid()::text))
  with check (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy docs_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid()::text));
