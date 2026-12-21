-- Which browser (anonymous visitor) or account made each calculation, so the monitor
-- can group a visitor's calculations. Filled in by the database, not the client.
alter table public.calc_logs
  add column if not exists user_id uuid default auth.uid() references auth.users(id) on delete set null;
create index if not exists calc_logs_user_id_idx on public.calc_logs (user_id);
