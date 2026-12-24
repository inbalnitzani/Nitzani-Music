// How a song is described to the embedding model. embed-songs and suggest-songs
// must agree on this, so it lives in one place.
export interface SongFields {
  title: string | null;
  lyrics: string | null;
  year: number | null;
  artists: string | null;
  authors: string | null;
  genres: string | null;
  keywords: string | null;
  // Filled from the lyrics by tag-songs (songs.mood, songs.tags, songs.concept_desc)
  mood?: string[] | null;
  themes?: string[] | null;
  description?: string | null;
}

const LYRICS_LIMIT = 3000;

/** "שנות ה-80 (1980s)" for 1983, so a brief that asks for an era finds the song. */
export function decade(year: number | null): string | null {
  if (!year || year < 1900 || year > 2100) return null;
  const start = Math.floor(year / 10) * 10;
  const short = start >= 2000 ? String(start) : String(start % 100);
  return `שנות ה-${short} (${start}s)`;
}

const list = (items?: string[] | null) => (items && items.length ? items.join(', ') : null);

export function songDocument(s: SongFields): string {
  const lines = [
    s.artists && `Artist: ${s.artists}`,
    s.authors && `Writers: ${s.authors}`,
    s.description && `About: ${s.description}`,
    list(s.mood) && `Mood: ${list(s.mood)}`,
    list(s.themes) && `Themes: ${list(s.themes)}`,
    s.genres && `Genres: ${s.genres}`,
    s.keywords && `Keywords: ${s.keywords}`,
    s.year && `Year: ${s.year}, ${decade(s.year)}`,
    s.lyrics && `Lyrics: ${s.lyrics.slice(0, LYRICS_LIMIT)}`,
  ].filter(Boolean);
  return lines.join('\n');
}
