// Reads each song's lyrics with Gemini and fills songs.mood (mood words),
// songs.tags (themes and uses) and songs.concept_desc (one sentence), all in Hebrew,
// so the Song Finder can match a brief like "something nostalgic for a summer ad".
//   {}                 tags the next batch of songs that have lyrics and no mood yet
//                      (open: pg_cron runs it at night, before the embedding backfill)
//   { song_ids: [..] } re-tags those songs, overwriting what is there (admin only)
// Returns { tagged, remaining }. Changing these fields clears the song's embedding,
// so embed-songs picks the song up again with the new description.
// Songs without real lyrics get an empty mood (checked, nothing to tag): from a title
// alone the model would only guess.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { generateJson, GeminiRateLimitError, GeminiTimeoutError } from '../_shared/gemini.ts';

const BATCH_SIZE = 10;
const LYRICS_EXCERPT = 1200;
const MIN_LYRICS = 25;

interface SongRow {
  id: number;
  title: string | null;
  lyrics: string;
  year: number | null;
  song_artists: { artists: { name?: string } | null }[];
}

interface Tagged {
  id: number;
  mood: string[];
  themes: string[];
  description: string;
}

const SYSTEM_PROMPT = `You tag songs in the catalog of an Israeli music licensing company, so that
music supervisors can find songs for ads, films and TV by mood and theme.

For every song in the list, from its title and lyrics, return:
- mood: 2 to 4 short words for how the song feels (for example: שמח, אופטימי, נוסטלגי, רומנטי, עצוב, אנרגטי, רגוע, מרגש, מצחיק, דרמטי).
- themes: 3 to 6 short words or phrases for what it is about and where it would fit
  (for example: אהבה, קיץ, ים, משפחה, ילדות, חגים, חתונה, געגוע, חופש, תקווה, מסיבה, טבע, ירושלים, צבא).
- description: one sentence, at most 20 words, saying what the song is about.

Write everything in Hebrew, even when the lyrics are in another language.
Base every answer on the lyrics; do not invent facts about the song, its singer or its history.
Return one entry per song, with the song's id.`;

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    songs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          mood: { type: 'array', items: { type: 'string' } },
          themes: { type: 'array', items: { type: 'string' } },
          description: { type: 'string' },
        },
        required: ['id', 'mood', 'themes', 'description'],
      },
    },
  },
  required: ['songs'],
};

const clean = (words: unknown, max: number) =>
  Array.isArray(words)
    ? [...new Set(words.filter((w): w is string => typeof w === 'string').map(w => w.trim()).filter(w => w && w.length <= 30))].slice(0, max)
    : [];

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const body = await req.json().catch(() => ({}));
  const songIds: unknown = body?.song_ids;

  if (songIds !== undefined) {
    const asUser = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user) return json({ error: 'Not signed in' }, 401);
    const { data: profile } = await asUser.from('profiles').select('role').eq('id', user.id).single();
    if (profile?.role !== 'admin') return json({ error: 'Admins only' }, 403);
    if (!Array.isArray(songIds) || !songIds.every(Number.isInteger) || songIds.length > BATCH_SIZE) {
      return json({ error: `song_ids must be up to ${BATCH_SIZE} integers` }, 400);
    }
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const untagged = () => admin.from('songs').select('id', { count: 'exact', head: true })
    .is('mood', null).not('lyrics', 'is', null).neq('lyrics', '');

  try {
    let query = admin.from('songs').select('id, title, lyrics, year, song_artists(artists(name))')
      .not('lyrics', 'is', null).neq('lyrics', '');
    query = Array.isArray(songIds) ? query.in('id', songIds) : query.is('mood', null).order('id').limit(BATCH_SIZE);
    const { data, error } = await query;
    if (error) throw error;
    const fetched = (data ?? []) as unknown as SongRow[];

    // "-" or a word or two is a placeholder, not lyrics: mark the song as checked
    // (empty mood) without asking the model, which could only guess from the title
    const placeholders = fetched.filter(s => s.lyrics.trim().length < MIN_LYRICS);
    if (placeholders.length > 0) {
      const { error: markError } = await admin.from('songs')
        .update({ mood: [], tags: [], concept_desc: null })
        .in('id', placeholders.map(s => s.id));
      if (markError) throw markError;
    }
    const songs = fetched.filter(s => s.lyrics.trim().length >= MIN_LYRICS);

    let tagged = 0;
    if (songs.length > 0) {
      const list = songs.map(s => [
        `id: ${s.id}`,
        `title: ${s.title ?? ''}`,
        `artist: ${s.song_artists.map(a => a.artists?.name).filter(Boolean).join(', ')}`,
        s.year ? `year: ${s.year}` : null,
        `lyrics: ${s.lyrics.slice(0, LYRICS_EXCERPT).replace(/\s+/g, ' ')}`,
      ].filter(Boolean).join('\n')).join('\n\n---\n\n');

      const answer = await generateJson<{ songs: Tagged[] }>(SYSTEM_PROMPT, [{ role: 'user', text: list }], RESPONSE_SCHEMA);
      const byId = new Map(answer.songs.map(t => [t.id, t]));

      for (const s of songs) {
        const t = byId.get(s.id);
        const mood = clean(t?.mood, 4);
        if (!t || mood.length === 0) continue; // left untagged; the next run tries again
        const { error: updateError } = await admin.from('songs').update({
          mood,
          tags: clean(t.themes, 6),
          concept_desc: typeof t.description === 'string' ? t.description.trim().slice(0, 200) || null : null,
        }).eq('id', s.id);
        if (updateError) throw updateError;
        tagged++;
      }
    }

    const { count } = await untagged();
    return json({ tagged, skipped: placeholders.length, remaining: count ?? 0 });
  } catch (err) {
    if (err instanceof GeminiRateLimitError) return json({ error: 'Gemini rate limit, wait a minute', rate_limited: true }, 429);
    if (err instanceof GeminiTimeoutError) return json({ error: 'Gemini took too long', timed_out: true }, 504);
    console.error('tag-songs failed:', err);
    return json({ error: 'Something went wrong' }, 500);
  }
});
