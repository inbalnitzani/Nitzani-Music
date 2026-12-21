-- Catalog management page: list artists / authors / keywords / genres with how many
-- songs use each, merge duplicates, and delete. All run as the caller, so the
-- admin-only RLS on these tables applies, and each also checks for an admin itself
-- (anonymous visitors count as signed in, so the role alone is not enough).

-- Which join table and column hold a kind's links to songs. Only these four kinds exist.
create or replace function private.catalog_link(kind text, out tag_table text, out link_table text, out link_column text)
language sql immutable set search_path = '' as $$
  select t.tag_table, t.link_table, t.link_column
  from (values
    ('artists',  'artists',  'song_artists',  'artist_id'),
    ('authors',  'authors',  'song_authors',  'author_id'),
    ('keywords', 'keywords', 'song_keywords', 'keyword_id'),
    ('genres',   'genres',   'song_genres',   'genre_id')
  ) as t(k, tag_table, link_table, link_column)
  where t.k = kind;
$$;

-- One page of a kind's names, with song counts. sort: 'name' or 'songs' (most first).
create or replace function public.catalog_tags(
  kind text, search text default '', sort text default 'name',
  page_offset int default 0, page_size int default 50
)
returns table (id int, name text, song_count bigint, total_count bigint)
language plpgsql stable set search_path = '' as $$
declare l record;
begin
  if not private.is_admin() then raise exception 'Admins only'; end if;
  select * into l from private.catalog_link(kind);
  if l.tag_table is null then raise exception 'Unknown kind %', kind; end if;
  return query execute format($q$
    with counted as (
      select t.id, t.name, count(j.song_id) as song_count
      from public.%I t
      left join public.%I j on j.%I = t.id
      where $1 = '' or t.name ilike '%%' || $1 || '%%'
      group by t.id, t.name
    )
    select id, name, song_count, count(*) over () as total_count
    from counted
    order by case when $2 = 'songs' then song_count end desc nulls last, name, id
    offset $3 limit $4
  $q$, l.tag_table, l.link_table, l.link_column)
  using coalesce(search, ''), sort, greatest(page_offset, 0), least(greatest(page_size, 1), 200);
end;
$$;

-- Move every song from source to target, then delete source. Returns the songs that
-- changed, so the page can refresh their Song Finder index.
create or replace function public.merge_catalog_tags(kind text, source_id int, target_id int)
returns int[]
language plpgsql set search_path = '' as $$
declare
  l record;
  affected int[];
begin
  if not private.is_admin() then raise exception 'Admins only'; end if;
  select * into l from private.catalog_link(kind);
  if l.tag_table is null then raise exception 'Unknown kind %', kind; end if;
  if source_id = target_id then raise exception 'Cannot merge a name into itself'; end if;

  execute format('select coalesce(array_agg(distinct song_id), ''{}'') from public.%I where %I = $1',
                 l.link_table, l.link_column)
    into affected using source_id;

  if kind = 'artists' then
    -- Performances first; their trigger keeps song_artists in step
    insert into public.performance_artists (performance_id, song_id, artist_id)
      select performance_id, song_id, target_id from public.performance_artists where artist_id = source_id
      on conflict do nothing;
    delete from public.performance_artists where artist_id = source_id;
  end if;

  execute format('insert into public.%I (song_id, %I) select song_id, $2 from public.%I where %I = $1 on conflict do nothing',
                 l.link_table, l.link_column, l.link_table, l.link_column)
    using source_id, target_id;
  execute format('delete from public.%I where %I = $1', l.link_table, l.link_column) using source_id;

  if kind in ('artists', 'authors') then
    -- Keep the target's photo; take the source's if the target has none
    execute format($q$
      update public.%1$I t set
        is_represented = coalesce(t.is_represented, false) or coalesce(s.is_represented, false),
        photo_path = coalesce(t.photo_path, s.photo_path),
        photo_x = case when t.photo_path is null then s.photo_x else t.photo_x end,
        photo_y = case when t.photo_path is null then s.photo_y else t.photo_y end,
        photo_zoom = case when t.photo_path is null then s.photo_zoom else t.photo_zoom end
      from public.%1$I s
      where t.id = $2 and s.id = $1
    $q$, l.tag_table) using source_id, target_id;
  end if;

  execute format('delete from public.%I where id = $1', l.tag_table) using source_id;
  return affected;
end;
$$;

-- Delete a name. For artists, a performance left with no artist is removed too.
create or replace function public.delete_catalog_tag(kind text, tag_id int)
returns int[]
language plpgsql set search_path = '' as $$
declare
  l record;
  affected int[];
begin
  if not private.is_admin() then raise exception 'Admins only'; end if;
  select * into l from private.catalog_link(kind);
  if l.tag_table is null then raise exception 'Unknown kind %', kind; end if;

  execute format('select coalesce(array_agg(distinct song_id), ''{}'') from public.%I where %I = $1',
                 l.link_table, l.link_column)
    into affected using tag_id;
  execute format('delete from public.%I where id = $1', l.tag_table) using tag_id;

  if kind = 'artists' then
    delete from public.performances p
    where p.song_id = any(affected)
      and not exists (select 1 from public.performance_artists pa where pa.performance_id = p.id);
  end if;
  return affected;
end;
$$;

revoke execute on function public.catalog_tags(text, text, text, int, int) from public, anon;
revoke execute on function public.merge_catalog_tags(text, int, int) from public, anon;
revoke execute on function public.delete_catalog_tag(text, int) from public, anon;
grant execute on function public.catalog_tags(text, text, text, int, int) to authenticated;
grant execute on function public.merge_catalog_tags(text, int, int) to authenticated;
grant execute on function public.delete_catalog_tag(text, int) to authenticated;
grant execute on function private.catalog_link(text) to authenticated;
