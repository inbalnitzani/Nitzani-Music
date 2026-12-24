-- Some writers were imported twice under spellings that differ only in
-- punctuation or spacing ("ג'ימבו ג'יי" / "ג׳ימבו ג׳יי" / "גי'מבו ג'יי",
-- "יוש  גרנות" with two spaces). Merge each group into one writer: the one with
-- the most songs stays, gets the others' songs, keeps "represented" if any of
-- them had it, and takes a photo from one of them if it has none. The original
-- links are kept in private.author_merge_backup so the merge can be undone.

create or replace function private.author_name_key(name text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(translate(lower(name), '׳״''"`’‘-–.', ''), '\s+', '', 'g');
$$;

create table if not exists private.author_merge_backup (
  author_id int, author_name text, is_represented boolean, kept_id int, song_id int,
  merged_at timestamptz default now()
);

do $$
declare
  grp record;
  keeper int;
  dup record;
begin
  for grp in
    select private.author_name_key(name) k from public.authors
    group by 1 having count(*) > 1
  loop
    select a.id into keeper from public.authors a
    where private.author_name_key(a.name) = grp.k
    order by (select count(*) from public.song_authors sa where sa.author_id = a.id) desc,
             (a.photo_path is not null) desc, a.id
    limit 1;

    for dup in
      select * from public.authors a
      where private.author_name_key(a.name) = grp.k and a.id <> keeper
    loop
      insert into private.author_merge_backup (author_id, author_name, is_represented, kept_id, song_id)
        select dup.id, dup.name, dup.is_represented, keeper, sa.song_id
        from public.song_authors sa where sa.author_id = dup.id;
      if not exists (select 1 from public.song_authors where author_id = dup.id) then
        insert into private.author_merge_backup (author_id, author_name, is_represented, kept_id, song_id)
          values (dup.id, dup.name, dup.is_represented, keeper, null);
      end if;

      insert into public.song_authors (song_id, author_id)
        select sa.song_id, keeper from public.song_authors sa
        where sa.author_id = dup.id
          and not exists (select 1 from public.song_authors x where x.song_id = sa.song_id and x.author_id = keeper);

      update public.authors k set
        is_represented = k.is_represented or coalesce(dup.is_represented, false),
        photo_path       = coalesce(k.photo_path, dup.photo_path),
        photo_x          = case when k.photo_path is null then dup.photo_x else k.photo_x end,
        photo_y          = case when k.photo_path is null then dup.photo_y else k.photo_y end,
        photo_zoom       = case when k.photo_path is null then dup.photo_zoom else k.photo_zoom end,
        photo_credit     = case when k.photo_path is null then dup.photo_credit else k.photo_credit end,
        photo_credit_url = case when k.photo_path is null then dup.photo_credit_url else k.photo_credit_url end
      where k.id = keeper;

      delete from public.song_authors where author_id = dup.id;
      delete from public.authors where id = dup.id;
    end loop;
  end loop;
end $$;
