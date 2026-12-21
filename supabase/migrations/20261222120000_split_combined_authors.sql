-- Some writer names were imported as one name for several people
-- ("דני בסן, יאיר ניצני ויושי שדה"). Split each into its writers: link every
-- song to each one (reusing an existing writer of that name, or adding one) and
-- remove the combined name. The original links are kept in
-- private.author_split_backup so the split can be undone.

create or replace function private.split_author_name(full_name text)
returns text[] language sql immutable set search_path = '' as $$
  with segs as (
    select trim(s) seg, o, max(o) over () last_o
    from unnest(regexp_split_to_array(full_name, '\s*[,،]\s*')) with ordinality u(s, o)
    where trim(s) <> ''
  ),
  fixed as (
    -- after a comma, a last part like "ויעקב פיטרו" just carries the "and"
    select case when o = last_o and o > 1 and seg ~ '^ו\S' and seg !~ '\sו\S' then substr(seg, 2) else seg end seg, o, last_o from segs
  ),
  parts as (
    -- the last part may join two names with "ו": split at the first " ו"
    select p, o, k from fixed,
    lateral unnest(case when o = last_o and seg ~ '\S\s+ו\S'
                        then array[regexp_replace(seg, '^(.*?\S)\s+ו(\S.*)$', '\1'), regexp_replace(seg, '^(.*?\S)\s+ו(\S.*)$', '\2')]
                        else array[seg] end) with ordinality v(p, k)
  )
  select array_agg(case trim(p) when 'יעקב םיטרו' then 'יעקב פיטרו' else trim(p) end order by o, k) from parts;
$$;

create table if not exists private.author_split_backup (
  author_id int, author_name text, song_id int, split_at timestamptz default now()
);

do $$
declare
  combined record;
  part text;
  part_id int;
begin
  for combined in select id, name from public.authors where name ~ '[,،]' loop
    insert into private.author_split_backup (author_id, author_name, song_id)
      select combined.id, combined.name, sa.song_id from public.song_authors sa where sa.author_id = combined.id;
    foreach part in array private.split_author_name(combined.name) loop
      select id into part_id from public.authors where name = part order by id limit 1;
      if part_id is null then
        insert into public.authors (name) values (part) returning id into part_id;
      end if;
      insert into public.song_authors (song_id, author_id)
        select sa.song_id, part_id from public.song_authors sa
        where sa.author_id = combined.id
          and not exists (select 1 from public.song_authors x where x.song_id = sa.song_id and x.author_id = part_id);
    end loop;
    delete from public.song_authors where author_id = combined.id;
    delete from public.authors where id = combined.id;
  end loop;
end $$;
