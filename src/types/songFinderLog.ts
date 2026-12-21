// One row of public.song_finder_logs, written by the suggest-songs Edge Function
export interface SongFinderLog {
  id: number;
  created_at: string;
  user_id: string | null;
  user_email: string | null;
  brief: string;
  is_follow_up: boolean;
  status: 'success' | 'error';
  http_status: number;
  error_message: string | null;
  model: string | null;
  reply: string | null;
  songs: { id: number; title: string; artist: string; link: string | null; reason: string }[] | null;
  duration_ms: number | null;
}
