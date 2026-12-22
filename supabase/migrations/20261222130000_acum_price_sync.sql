-- Keep the calculator's base prices in step with ACUM's published sync tariff.
-- The sync-acum-prices function reads ACUM's page once a day and updates
-- price_table. Our own fee is added in the calculator code, not stored here.

-- The last column is ACUM's "each extra minute" price, not VAT.
alter table public.price_table rename column vat_amount to extra_minute;
alter table public.price_table add column if not exists updated_at timestamptz not null default now();
alter table public.price_table
  add constraint price_table_unique_row unique (license_type, media_type, territory);

-- One row per sync run: what changed, or why nothing was applied.
create table public.price_sync_log (
  id bigint generated always as identity primary key,
  ran_at timestamptz not null default now(),
  status text not null check (status in ('unchanged', 'updated', 'held', 'error')),
  trigger text not null default 'schedule',
  changes jsonb not null default '[]'::jsonb,
  message text
);
alter table public.price_sync_log enable row level security;
create policy "admins read price_sync_log" on public.price_sync_log
  for select to authenticated using ((select private.is_admin()));
create index price_sync_log_ran_at on public.price_sync_log (ran_at desc);

-- Run the sync every day at 05:00 Israel time (03:00 UTC).
create extension if not exists pg_net;
create extension if not exists pg_cron;
select cron.schedule(
  'sync-acum-prices',
  '0 3 * * *',
  $$ select net.http_post(
       url := 'https://cdxfiukybimfperemdcn.supabase.co/functions/v1/sync-acum-prices',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body := '{"trigger": "schedule"}'::jsonb,
       timeout_milliseconds := 30000
     ) $$
);
