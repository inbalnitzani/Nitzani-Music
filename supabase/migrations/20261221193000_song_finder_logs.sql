-- One row per Song Finder request, written by the suggest-songs Edge Function (service role)
create table public.song_finder_logs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete set null,
  user_email text,
  brief text not null,
  is_follow_up boolean not null default false,
  status text not null check (status in ('success', 'error')),
  http_status int not null,
  error_message text,
  model text,
  reply text,
  songs jsonb,
  duration_ms int
);

create index song_finder_logs_created_at_idx on public.song_finder_logs (created_at desc);
create index song_finder_logs_user_id_idx on public.song_finder_logs (user_id);

alter table public.song_finder_logs enable row level security;

-- Admins read; nobody writes from the browser (the function uses the service role)
create policy "song_finder_logs admin read" on public.song_finder_logs
  for select to authenticated using ((select private.is_admin()));
