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

-- Tasks and calendar events whose reminder time has come and that have not been sent yet.
drop function if exists public.due_reminders();
create function public.due_reminders()
returns table (id uuid, user_id uuid, kind text, title text, data jsonb, remind_at timestamptz)
language sql security definer set search_path = public as $$
  select r.id, r.user_id, r.kind, r.data->>'title', r.data, t.at
  from records r
  cross join lateral (select nullif(r.data->>'remind_at', '')::timestamptz as at) t
  where r.kind in ('task', 'event')
    and not r.deleted
    and coalesce((r.data->>'done')::boolean, false) = false
    and t.at <= now()
    and t.at > now() - interval '1 day'
    and not exists (select 1 from reminder_log l where l.record_id = r.id and l.remind_at = t.at);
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

-- 8. Alerts while the app is closed. Nothing to paste: the send-reminders function makes
--    its own alert keys on its first run and keeps them in Vault (encrypted).
--    Deploy supabase/functions/send-reminders first, with "Verify JWT" turned off;
--    the schedule below proves itself to the function with a secret that never leaves Vault.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'stardesk_cron_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
      'stardesk_cron_secret', 'Star Desk: lets the schedule start the alert sender');
  end if;
end $$;

-- The app asks for the public alert key when you turn alerts on for a device.
create or replace function public.vapid_public_key()
returns text language sql stable security definer set search_path = public as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'stardesk_vapid_public';
$$;
revoke execute on function public.vapid_public_key() from public, anon;
grant execute on function public.vapid_public_key() to authenticated;

-- When you have already seen a reminder in the open app, it is not sent again.
create or replace function public.reminder_seen(p_id uuid, p_at timestamptz)
returns void language sql security definer set search_path = public as $$
  insert into reminder_log (record_id, remind_at)
  select p_id, p_at where exists (select 1 from records where id = p_id and user_id = auth.uid())
  on conflict do nothing;
$$;
revoke execute on function public.reminder_seen(uuid, timestamptz) from public, anon;
grant execute on function public.reminder_seen(uuid, timestamptz) to authenticated;

-- Every minute: send what is due. Once a day: forget old send records.
select cron.schedule('stardesk-reminders', '* * * * *', $job$
  select net.http_post(
    url := 'https://yydtntjiqpnzwfkyfnqm.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'stardesk_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000)
$job$);
select cron.schedule('stardesk-reminder-log-cleanup', '17 3 * * *',
  $job$ delete from public.reminder_log where sent_at < now() - interval '30 days' $job$);
