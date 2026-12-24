// Writes Gemini embeddings into songs.embedding.
//   { song_ids: [1, 2] }  re-embeds those songs (SongForm calls this after a save)
//   {}                    embeds the next batch of songs that have no embedding yet, then
//                         songs embedded by an older version of the song description
//                         (open: pg_cron runs it every few minutes at night)
// Returns { embedded, remaining }; the admin page keeps calling until remaining is 0.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { documentText, embedMany, GeminiRateLimitError } from '../_shared/gemini.ts';
import { songDocument } from '../_shared/songs.ts';

const BATCH_SIZE = 50;
// Bump when songDocument changes, so the backfill rebuilds every song's embedding
// with the new description. Until then a song keeps its old one, so it stays findable.
// 2: mood, themes, description and decade.
const EMBED_VERSION = 2;
const SONG_FIELDS = 'id, title, lyrics, year, mood, tags, concept_desc, song_artists(artists(name)), song_authors(authors(name)), song_genres(genres(name)), song_keywords(keywords(name))';

type Named = { name?: string } | null;
interface SongRow {
  id: number;
  title: string | null;
  lyrics: string | null;
  year: number | null;
  mood: string[] | null;
  tags: string[] | null;
  concept_desc: string | null;
  song_artists: { artists: Named }[];
  song_authors: { authors: Named }[];
  song_genres: { genres: Named }[];
  song_keywords: { keywords: Named }[];
}

const names = (rows: Named[]) => rows.map(r => r?.name).filter(Boolean).join(', ') || null;

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const body = await req.json().catch(() => ({}));
  const songIds: unknown = body?.song_ids;

  // Anyone may ask for the backfill ({} with no song_ids): it only fills in songs that
  // have no embedding, which is work that has to happen anyway. pg_cron calls it this
  // way at night, so songs whose re-index failed (a Gemini rate limit after a save or a
  // rename) don't stay out of the Song Finder. Re-embedding chosen songs is admin only.
  if (songIds !== undefined) {
    // Check the caller is an admin, using their own token (RLS lets them read their profile)
    const asUser = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user) return json({ error: 'Not signed in' }, 401);
    const { data: profile } = await asUser.from('profiles').select('role').eq('id', user.id).single();
    if (profile?.role !== 'admin') return json({ error: 'Admins only' }, 403);
  }
  if (songIds !== undefined && (!Array.isArray(songIds) || !songIds.every(Number.isInteger) || songIds.length > BATCH_SIZE)) {
    return json({ error: `song_ids must be up to ${BATCH_SIZE} integers` }, 400);
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  try {
    let songs: SongRow[];
    if (Array.isArray(songIds)) {
      const { data, error } = await admin.from('songs').select(SONG_FIELDS).in('id', songIds);
      if (error) throw error;
      songs = (data ?? []) as unknown as SongRow[];
    } else {
      // Songs missing from the Song Finder first, then stale ones
      const { data: missing, error } = await admin.from('songs').select(SONG_FIELDS)
        .is('embedding', null).order('id').limit(BATCH_SIZE);
      if (error) throw error;
      songs = (missing ?? []) as unknown as SongRow[];
      if (songs.length < BATCH_SIZE) {
        const { data: stale, error: staleError } = await admin.from('songs').select(SONG_FIELDS)
          .not('embedding', 'is', null).lt('embedding_version', EMBED_VERSION)
          // not songs still waiting for tag-songs: they'd only be rebuilt again once tagged
          .or('mood.not.is.null,lyrics.is.null,lyrics.eq.')
          .order('id').limit(BATCH_SIZE - songs.length);
        if (staleError) throw staleError;
        songs = songs.concat((stale ?? []) as unknown as SongRow[]);
      }
    }

    if (songs.length > 0) {
      const vectors = await embedMany(songs.map(s => documentText(s.title, songDocument({
        title: s.title,
        lyrics: s.lyrics,
        year: s.year,
        artists: names(s.song_artists.map(r => r.artists)),
        authors: names(s.song_authors.map(r => r.authors)),
        genres: names(s.song_genres.map(r => r.genres)),
        keywords: names(s.song_keywords.map(r => r.keywords)),
        mood: s.mood,
        themes: s.tags,
        description: s.concept_desc,
      }))));

      for (let i = 0; i < songs.length; i++) {
        const { error: updateError } = await admin
          .from('songs')
          .update({ embedding: JSON.stringify(vectors[i]), embedding_version: EMBED_VERSION })
          .eq('id', songs[i].id);
        if (updateError) throw updateError;
      }
    }

    const { count } = await admin.from('songs').select('id', { count: 'exact', head: true })
      .or(`embedding.is.null,embedding_version.lt.${EMBED_VERSION}`);
    return json({ embedded: songs.length, remaining: count ?? 0 });
  } catch (err) {
    if (err instanceof GeminiRateLimitError) return json({ error: 'Gemini rate limit, wait a minute', rate_limited: true }, 429);
    console.error('embed-songs failed:', err);
    return json({ error: 'Something went wrong' }, 500);
  }
});
