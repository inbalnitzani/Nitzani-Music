-- Catalog page: also return the first three songs (by title) of each name, so the
-- list can show song names that link to them.
drop function if exists public.catalog_tags(text, text, text, int, int);

create function public.catalog_tags(
  kind text, search text default '', sort text default 'name',
  page_offset int default 0, page_size int default 50
)
returns table (id int, name text, song_count bigint, total_count bigint, sample_songs jsonb)
language plpgsql stable set search_path = '' as $$
declare l record;
begin
  if not private.is_admin() then raise exception 'Admins only'; end if;
  select * into l from private.catalog_link(kind);
  if l.tag_table is null then raise exception 'Unknown kind %', kind; end if;
  return query execute format($q$
    with counted as (
      select t.id, t.name, count(j.song_id) as song_count
      from public.%1$I t
      left join public.%2$I j on j.%3$I = t.id
      where $1 = '' or t.name ilike '%%' || $1 || '%%'
      group by t.id, t.name
    ),
    page as (
      select id, name, song_count, count(*) over () as total_count
      from counted
      order by case when $2 = 'songs' then song_count end desc nulls last, name, id
      offset $3 limit $4
    )
    select p.id, p.name, p.song_count, p.total_count,
      coalesce((
        select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title) order by s.title)
        from (
          select s.id, s.title from public.%2$I j join public.songs s on s.id = j.song_id
          where j.%3$I = p.id order by s.title limit 3
        ) s
      ), '[]'::jsonb) as sample_songs
    from page p
    order by case when $2 = 'songs' then p.song_count end desc nulls last, p.name, p.id
  $q$, l.tag_table, l.link_table, l.link_column)
  using coalesce(search, ''), sort, greatest(page_offset, 0), least(greatest(page_size, 1), 200);
end;
$$;
revoke execute on function public.catalog_tags(text, text, text, int, int) from public, anon;
grant execute on function public.catalog_tags(text, text, text, int, int) to authenticated;
