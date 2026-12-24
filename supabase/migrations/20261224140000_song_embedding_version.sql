-- Rebuild embeddings without taking songs out of the Song Finder.
--
-- embed-songs writes the version of the song description it used (EMBED_VERSION
-- in the function). Its backfill first embeds songs with no embedding, then
-- rebuilds songs with an older version, which keep their old embedding until then.
-- Version 2 adds mood, themes, description and decade, so every song is rebuilt.
alter table public.songs add column if not exists embedding_version smallint not null default 1;

-- A new title, lyrics or year still clears the embedding (the old one describes
-- another song). New tags from tag-songs only mark it stale, so the song stays
-- findable with its old embedding until the backfill rebuilds it.
create or replace function public.clear_song_embedding()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.title is distinct from old.title or new.lyrics is distinct from old.lyrics
     or new.year is distinct from old.year then
    new.embedding := null;
  elsif new.concept_desc is distinct from old.concept_desc
     -- an empty mood just marks a song with no real lyrics as checked: nothing changes
     or coalesce(new.mood, '{}') is distinct from coalesce(old.mood, '{}')
     or coalesce(new.tags, '{}') is distinct from coalesce(old.tags, '{}') then
    new.embedding_version := 0;
  end if;
  return new;
end;
$$;
