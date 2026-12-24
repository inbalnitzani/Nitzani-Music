-- Give the Song Finder more to go on than title, people, tags and lyrics.
--
-- songs.mood, songs.tags and songs.concept_desc have been in the table since the
-- start but were always empty. The tag-songs Edge Function now fills them from
-- each song's lyrics: mood words (שמח, נוסטלגי), themes and uses (אהבה, קיץ,
-- חתונה) and a one-sentence description. The embedding text and the candidate
-- list the model picks from both include them, and the decade (worked out from
-- the year in code, so no column is needed).

-- year_nicks labelled the 1990s "00's"
update public.songs set year_nicks = replace(year_nicks, '00''s', '90''s')
where year_nicks like '1990,%' and year_nicks like '%00''s%';

-- A song's description changed, so its embedding is stale
create or replace function public.clear_song_embedding()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.title is distinct from old.title or new.lyrics is distinct from old.lyrics
     or new.year is distinct from old.year or new.concept_desc is distinct from old.concept_desc
     -- an empty mood just marks a song with no real lyrics as checked: nothing changes
     or coalesce(new.mood, '{}') is distinct from coalesce(old.mood, '{}')
     or coalesce(new.tags, '{}') is distinct from coalesce(old.tags, '{}') then
    new.embedding := null;
  end if;
  return new;
end;
$$;

-- match_songs also returns the new fields, for the model that picks the 5 songs
drop function if exists public.match_songs(vector, integer);
create function public.match_songs(query_embedding vector, match_count integer default 40)
returns table(id integer, title text, lyrics text, year integer, link text, artists text, authors text,
              genres text, keywords text, similarity double precision, represented boolean,
              mood text[], themes text[], description text)
language sql stable set search_path to 'public', 'extensions'
as $function$
  with closest as (
    select s.id from songs s
    where s.embedding is not null
    order by s.embedding <=> query_embedding
    limit least(match_count, 100)
  ),
  closest_represented as (
    select s.id from songs s
    where s.embedding is not null and private.song_is_represented(s.id)
    order by (s.embedding <=> query_embedding) + 0
    limit least(greatest(match_count / 4, 5), 25)
  ),
  ids as (select id from closest union select id from closest_represented)
  select
    s.id, s.title, s.lyrics, s.year, s.link,
    (select string_agg(a.name, ', ') from song_artists sa join artists a on a.id = sa.artist_id where sa.song_id = s.id),
    (select string_agg(a.name, ', ') from song_authors sa join authors a on a.id = sa.author_id where sa.song_id = s.id),
    (select string_agg(g.name, ', ') from song_genres sg join genres g on g.id = sg.genre_id where sg.song_id = s.id),
    (select string_agg(k.name, ', ') from song_keywords sk join keywords k on k.id = sk.keyword_id where sk.song_id = s.id),
    1 - (s.embedding <=> query_embedding),
    private.song_is_represented(s.id),
    s.mood, s.tags, s.concept_desc
  from songs s join ids using (id)
  order by s.embedding <=> query_embedding;
$function$;

-- As before: only the Edge Functions (service role) may call it
revoke all on function public.match_songs(vector, integer) from public, anon, authenticated;
grant execute on function public.match_songs(vector, integer) to service_role;

-- New songs get tagged at night too: every 5 minutes from 01:00 to 01:55 UTC
-- (03:00-03:55 in Israel), 10 songs a call, an hour before the embedding backfill
-- (backfill-song-embeddings) re-indexes them with their new description.
select cron.schedule(
  'tag-new-songs',
  '*/5 1 * * *',
  $$ select net.http_post(
       url := 'https://cdxfiukybimfperemdcn.supabase.co/functions/v1/tag-songs',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body := '{}'::jsonb,
       timeout_milliseconds := 60000
     ) $$
);
