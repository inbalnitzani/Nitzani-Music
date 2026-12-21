-- Songs by writers Nitzani Music represents come first, everywhere songs are searched.

create or replace function private.song_is_represented(p_song_id int)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.song_authors sa join public.authors a on a.id = sa.author_id
    where sa.song_id = p_song_id and a.is_represented
  );
$$;

-- Songs table: represented writers' songs first, then the usual order.
create or replace function public.filter_songs(
  search text default null, artist_names text[] default null, author_names text[] default null,
  keyword_names text[] default null, genre_names text[] default null,
  page_offset int default 0, page_size int default 20
)
returns jsonb language sql stable set search_path = '' as $$
  with matches as (
    select s.id, s.score, private.song_is_represented(s.id) as represented
    from public.songs s
    where (coalesce(search, '') = ''
           or s.title ilike '%' || search || '%'
           or s.lyrics ilike '%' || search || '%')
      and (coalesce(cardinality(artist_names), 0) = 0 or exists (
            select 1 from public.song_artists sa join public.artists a on a.id = sa.artist_id
            where sa.song_id = s.id and a.name = any (artist_names)))
      and (coalesce(cardinality(author_names), 0) = 0 or exists (
            select 1 from public.song_authors sa join public.authors a on a.id = sa.author_id
            where sa.song_id = s.id and a.name = any (author_names)))
      and (coalesce(cardinality(keyword_names), 0) = 0 or exists (
            select 1 from public.song_keywords sk join public.keywords k on k.id = sk.keyword_id
            where sk.song_id = s.id and k.name = any (keyword_names)))
      and (coalesce(cardinality(genre_names), 0) = 0 or exists (
            select 1 from public.song_genres sg join public.genres g on g.id = sg.genre_id
            where sg.song_id = s.id and g.name = any (genre_names)))
  ),
  page as (
    select id, score, represented from matches
    order by represented desc, score desc, id
    offset greatest(page_offset, 0)
    limit greatest(page_size, 1)
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'ids', coalesce((select jsonb_agg(id order by represented desc, score desc, id) from page), '[]'::jsonb)
  );
$$;

-- Song Finder candidates: the closest songs overall, plus the closest songs by
-- represented writers (so they are always in the running), each marked.
drop function if exists public.match_songs(vector, int);
create function public.match_songs(query_embedding vector, match_count int default 40)
returns table (id int, title text, lyrics text, year int, link text, artists text, authors text,
               genres text, keywords text, similarity double precision, represented boolean)
language sql stable set search_path = 'public', 'extensions' as $$
  with closest as (
    select s.id from songs s
    where s.embedding is not null
    order by s.embedding <=> query_embedding
    limit least(match_count, 100)
  ),
  closest_represented as (
    select s.id from songs s
    where s.embedding is not null and private.song_is_represented(s.id)
    -- "+ 0" keeps this an exact scan: the vector index would only look at a few
    -- dozen nearest songs and then filter, leaving almost no represented ones.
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
    private.song_is_represented(s.id)
  from songs s join ids using (id)
  order by s.embedding <=> query_embedding;
$$;
revoke execute on function public.match_songs(vector, int) from public, anon, authenticated;
grant execute on function public.match_songs(vector, int) to service_role;

-- Catalog lists: represented names first (artists and writers), and say which they are.
drop function if exists public.catalog_tags(text, text, text, int, int);
create function public.catalog_tags(
  kind text, search text default '', sort text default 'name',
  page_offset int default 0, page_size int default 50
)
returns table (id int, name text, song_count bigint, total_count bigint, sample_songs jsonb, is_represented boolean)
language plpgsql stable set search_path = '' as $$
declare l record; rep text;
begin
  if not private.is_admin() then raise exception 'Admins only'; end if;
  select * into l from private.catalog_link(kind);
  if l.tag_table is null then raise exception 'Unknown kind %', kind; end if;
  rep := case when kind in ('artists', 'authors') then 't.is_represented' else 'false' end;
  return query execute format($q$
    with counted as (
      select t.id, t.name, count(j.song_id) as song_count, coalesce(%4$s, false) as is_represented
      from public.%1$I t
      left join public.%2$I j on j.%3$I = t.id
      where $1 = '' or t.name ilike '%%' || $1 || '%%'
      group by t.id, t.name, 4
    ),
    page as (
      select id, name, song_count, is_represented, count(*) over () as total_count
      from counted
      order by is_represented desc, case when $2 = 'songs' then song_count end desc nulls last, name, id
      offset $3 limit $4
    )
    select p.id, p.name, p.song_count, p.total_count,
      coalesce((
        select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title) order by s.title)
        from (
          select s.id, s.title from public.%2$I j join public.songs s on s.id = j.song_id
          where j.%3$I = p.id order by s.title limit 3
        ) s
      ), '[]'::jsonb),
      p.is_represented
    from page p
    order by p.is_represented desc, case when $2 = 'songs' then p.song_count end desc nulls last, p.name, p.id
  $q$, l.tag_table, l.link_table, l.link_column, rep)
  using coalesce(search, ''), sort, greatest(page_offset, 0), least(greatest(page_size, 1), 200);
end;
$$;
revoke execute on function public.catalog_tags(text, text, text, int, int) from public, anon;
grant execute on function public.catalog_tags(text, text, text, int, int) to authenticated;

-- Song Finder calls match_songs as the service role, which needs the private schema
-- for private.song_is_represented (signed-in users already have it).
grant usage on schema private to service_role;
