-- A song's Song Finder embedding is cleared whenever the song or its writers,
-- artists, genres or keywords change, and the site asks for a new one right
-- away. If that request fails (usually a Gemini rate limit) nothing retried it,
-- so the song dropped out of the Song Finder until someone ran "Index songs" by
-- hand: 654 songs had piled up this way.
--
-- Every 5 minutes from 02:00 to 03:55 UTC (04:00-05:55 in Israel), ask
-- embed-songs for the backfill: up to 50 songs with no embedding per call, so
-- up to 1,200 a night. When nothing is missing a call does almost nothing, and
-- a call that hits the rate limit is simply retried 5 minutes later.
select cron.schedule(
  'backfill-song-embeddings',
  '*/5 2-3 * * *',
  $$ select net.http_post(
       url := 'https://cdxfiukybimfperemdcn.supabase.co/functions/v1/embed-songs',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body := '{}'::jsonb,
       timeout_milliseconds := 120000
     ) $$
);
