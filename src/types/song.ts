// One performance (recording) of a song; artists listed together sang it together
export interface Performance {
  id: number;
  artists: { id: string; name: string }[];
}

export interface Song {
  id: string;
  title: string;
  artists: string[]; // every performer of the song, flattened (for filters and export)
  performances?: Performance[];
  authors: string[];
  keywords: string[];
  lyrics: string;
  genres: string[];
  year: number | null;
  link: string;
  is_free: boolean;
  score: number;
}; 

export interface SongFilters {
  keywords?: string[];
  authors?: string[];
  artists?: string[];
  searchText?: string;
  genres?: string[];
}

export interface RawSongFromSupabase {
  id: string;
  title: string;
  lyrics: string;
  year: number | null;
  link: string;
  is_free: boolean;
  score: number;
  song_artists?: { artists?: { name?: string } | null }[];
  performances?: {
    id: number;
    performance_artists?: { artist_id: string; artists?: { id: string; name?: string } | null }[];
  }[];
  song_authors?: { authors?: { name?: string } | null }[];
  song_keywords?: { keywords?: { name?: string } | null }[];
  song_genres?: { genres?: { name?: string } | null }[];
}
