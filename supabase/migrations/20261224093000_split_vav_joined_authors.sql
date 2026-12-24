-- Writer names like "אבנר קנר ויואל לרנר" held two (or three) writers joined
-- with "ו". Split each into its writers, from a hand-checked list (names of one
-- person that start with ו, like "יונה וולך" or "לודוויג ואן בטהובן", are not
-- in it). Every song is linked to each writer: an existing writer when one has
-- that name (ignoring punctuation and spacing), or a new one. A few parts are
-- written with the spelling the catalog already uses ("אלונה קימחי", "דויד
-- ברוזה"). The combined name is then removed. The original links are kept in
-- private.author_split_backup so the split can be undone.
--
-- Also merged: two spellings of the same writer that the earlier merge did not
-- catch ("מאנוס חדג'ידקיס" into "מנוס חאדג'ידאקיס", "רוני וויס" into
-- "רוני וייס"), backed up in private.author_merge_backup.

do $$
declare
  rec record;
  part text;
  part_id int;
  pair record;
begin
  for pair in select * from (values (605, 842), (1157, 296)) v(dup, keeper)
              where exists (select 1 from public.authors where id = v.dup)
                and exists (select 1 from public.authors where id = v.keeper)
  loop
    insert into private.author_merge_backup (author_id, author_name, is_represented, kept_id, song_id)
      select a.id, a.name, a.is_represented, pair.keeper, sa.song_id
      from public.authors a left join public.song_authors sa on sa.author_id = a.id where a.id = pair.dup;
    insert into public.song_authors (song_id, author_id)
      select sa.song_id, pair.keeper from public.song_authors sa
      where sa.author_id = pair.dup
        and not exists (select 1 from public.song_authors x where x.song_id = sa.song_id and x.author_id = pair.keeper);
    update public.authors k set is_represented = k.is_represented or d.is_represented
      from public.authors d where k.id = pair.keeper and d.id = pair.dup;
    delete from public.song_authors where author_id = pair.dup;
    delete from public.authors where id = pair.dup;
  end loop;

  for rec in
    select v.id, v.parts, a.name from (values
  (1052, array['אבי גרייניק','עידן אלתרמן']),
  (49, array['אביב גפן','שירה גפן']),
  (48, array['אבנר קנר','יואל לרנר']),
  (583, array['אבנר קנר','יוני רכטר']),
  (959, array['אהוד צוייג','שרה צוייג']),
  (262, array['אורן ברזילי','שי להב']),
  (735, array['אחינועם ניני','גיל דור']),
  (911, array['אייל דסאו','עידן יסקין']),
  (1013, array['אייל שחר','שי להב']),
  (768, array['איילת ציוני','גילי ליבר']),
  (675, array['אילן וירצברג','שמעון גלבץ']),
  (1203, array['איתן נחמיאס גלס','מירי פיגנבוים']),
  (567, array['אלון אולארצ''יק','אלעד אדר']),
  (1089, array['אלון אולארצ''יק','אפריים שמיר']),
  (512, array['אלון אולארצ''יק','דני סנדרסון']),
  (169, array['אלון אולארצ''יק','דני סנדרסון']),
  (145, array['אלון אולארצ''יק','דני סנדרסון']),
  (644, array['אלון אולארצ''יק','יוני רכטר']),
  (227, array['אלון אולארצ''יק','יצחק קלפטר']),
  (832, array['אלון אולארצ''יק','מאיר גולדברג']),
  (127, array['אלון אולארצ''יק','מיקי שביב']),
  (1159, array['אלון הלל','רמי קליינשטיין']),
  (31, array['אלון נדל','יוני רכטר']),
  (1113, array['אלונה קימחי','יעקב רוטבליט']),
  (1001, array['אלונה קימחי','מיכה שיטרית']),
  (137, array['אמיר בן דוד','אייל שכטר']),
  (405, array['אמיר צורף','תמיר אלברט']),
  (431, array['אניה בוקשטיין','ג''וני גולדשטיין']),
  (603, array['אסי דיין','עלי מוהר']),
  (1118, array['אסף אמדורסקי','ג''נגו']),
  (327, array['אפריים שמיר','דני סנדרסון']),
  (674, array['אפריים שמיר','יצחק קלפטר']),
  (1031, array['ארן אמיר','דודי לוי']),
  (1206, array['אריאל זילבר','שלום חנוך']),
  (128, array['אריק איינשטיין','שלום חנוך']),
  (15, array['אריק ברמן','איה כורם']),
  (1141, array['ארן אמיר','דודי לוי']),
  (684, array['ארקדי דוכין','מאיר בנאי']),
  (646, array['ברוך פרידלנד','ארז הקיני']),
  (298, array['ברוך פרידלנד','דורון מזר']),
  (816, array['ברוך פרידלנד','עופר שמואלי']),
  (195, array['ברי סחרוף','דן תורן']),
  (1037, array['ברי סחרוף','יזהר אשדות']),
  (401, array['ג''וני גולדשטיין','תום רהב']),
  (52, array['ג''ורג'' וייס','בוב ת''יל']),
  (485, array['גברי בנאי','אלברט סבג']),
  (631, array['גדעון כפן','צרויה להב']),
  (904, array['גיא אסיף','רועי צ''יקי ארד']),
  (184, array['גידי קורן','שלמה ארצי']),
  (28, array['דוד קריבושי','מוטי המר']),
  (170, array['דודי לוי','אילן דמרי']),
  (447, array['דודי לוי','דורון פלסקוב']),
  (779, array['דודי לוי','דן תורן']),
  (761, array['דודי לוי','מאיה פז']),
  (51, array['דודי לוי','מאיר גולדברג']),
  (461, array['דודי לוי','מיקיאגי']),
  (661, array['דודי לוי','מרים דווים']),
  (594, array['דודי לוי','רונן בן טל']),
  (526, array['דודי לוי','שי להב']),
  (988, array['דורי בן זאב','דודו וייזר']),
  (171, array['דורי בן זאב','שלום חנוך']),
  (91, array['דויד ברוזה','יזהר אשדות']),
  (29, array['דן תורן','ג''וני']),
  (996, array['דן תורן','לאה גולדברג']),
  (1011, array['דן תורן','פיטר רוט']),
  (588, array['דן תורן','רותם חן']),
  (839, array['דני סנדרסון','אלון אולארצ''יק']),
  (5, array['דני סנדרסון','יוני רכטר']),
  (543, array['דני סנדרסון','יצחק קלפטר']),
  (1185, array['דני סנדרסון','מנחם זילברמן']),
  (152, array['דתיה בן דור','דנידין']),
  (426, array['יאיר ניצני','יושי שדה']),
  (280, array['יאיר ניצני','יזהר אשדות']),
  (471, array['יאיר ניצני','צוף פילוסוף']),
  (207, array['יגאל בשן','אלדד שרים']),
  (907, array['יהודה פוליקר','מיקי שביב']),
  (725, array['יוני רועה','ראובן (רובנס) סלמון']),
  (760, array['יוני רכטר','שם טוב לוי']),
  (638, array['יונתן גולדשטיין','יהונתן מרגי']),
  (177, array['יורם טהרלב','דני ליטאי']),
  (745, array['יזהר אשדות','עפרה חזה']),
  (964, array['ינון יהל','דורון מדלי']),
  (635, array['יעקב רוטבליט','דורי בן זאב']),
  (608, array['יעקב רוטבליט','שלום חנוך']),
  (1060, array['ירון כהן','לי אזרק']),
  (232, array['ירון כהן','שלומי שבת']),
  (826, array['ישראל ברייט','גלעד ברייט']),
  (737, array['ישראל ברייט','סמי בדרה']),
  (217, array['מאור אדרי','דורון מדלי']),
  (354, array['מאיר אריאל','דני ליטני']),
  (58, array['מאיר אריאל','שלום חנוך']),
  (580, array['מאיר גולדברג','דודי לוי']),
  (1081, array['מאיר גולדברג','ניצן מרקוביץ''']),
  (60, array['מאיר גולדברג','שי להב']),
  (945, array['מוקי','עברי לידר']),
  (108, array['מיקי שביב','אלון אולארצ''יק']),
  (763, array['מיקיאגי','ערן כמנלבוגן']),
  (211, array['מירי מסיקה','לירז רוסו']),
  (590, array['מנוס חאדג''ידאקיס','ניקוס גטסוס']),
  (1073, array['מני קוממי','מלי קוממי']),
  (499, array['נדב מדינה','אבנר צדוק']),
  (288, array['נוי פדלון','איתן דרמון','עדן חסון']),
  (69, array['נתן כהן','אריה ברק']),
  (821, array['סי היימן','אבי נשר']),
  (689, array['סי היימן','גלעד עצמון']),
  (985, array['סי היימן','קובי אייזנמן']),
  (155, array['עברי לידר','ג''וני']),
  (648, array['עברי לידר','ג''וני גולדשטיין']),
  (560, array['עופר פריאון','ערן פריאון']),
  (899, array['עלי מוהר','חיים מרין']),
  (216, array['עלי מוהר','מאור כהן']),
  (685, array['עלי מוהר','שלום ויינשטיין']),
  (915, array['פריד אל אטרש','ניסן כהן מלמד']),
  (561, array['צפנת ירון','שם טוב לוי']),
  (857, array['צרויה להב','יהודה פוליקר']),
  (57, array['ראובן גבירץ','גיא יפה']),
  (330, array['רבי נחמן מברסלב','נעמי שמר']),
  (1146, array['שאנן סטריט','דודוש קלמס']),
  (949, array['שלום חנוך','רוב האקסלי']),
  (547, array['שלומי שבת','רן אביב']),
  (119, array['תלמה אליגון','חיה פרנקל'])
    ) v(id, parts) join public.authors a on a.id = v.id
  loop
    insert into private.author_split_backup (author_id, author_name, song_id)
      select rec.id, rec.name, sa.song_id from public.song_authors sa where sa.author_id = rec.id;
    foreach part in array rec.parts loop
      select id into part_id from public.authors
        where private.author_name_key(name) = private.author_name_key(part) and id <> rec.id
        order by (name = part) desc, id limit 1;
      if part_id is null then
        insert into public.authors (name) values (part) returning id into part_id;
      end if;
      insert into public.song_authors (song_id, author_id)
        select sa.song_id, part_id from public.song_authors sa
        where sa.author_id = rec.id
          and not exists (select 1 from public.song_authors x where x.song_id = sa.song_id and x.author_id = part_id);
    end loop;
    delete from public.song_authors where author_id = rec.id;
    delete from public.authors where id = rec.id;
  end loop;
end $$;
