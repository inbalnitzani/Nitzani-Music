import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ExternalLink, X } from 'lucide-react';

/** The video id of a YouTube link (watch?v=, youtu.be/, /shorts/, /embed/, /live/), or null. */
export function youTubeId(link: string | null | undefined): string | null {
  if (!link) return null;
  try {
    const url = new URL(link.trim());
    const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
    let id: string | null = null;
    if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      id = url.searchParams.get('v');
      if (!id) {
        const m = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
        id = m?.[1] ?? null;
      }
    }
    return id && /^[\w-]{6,20}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Start time in seconds from a link's t= / start= (e.g. 90, 1m30s), if any. */
function startSeconds(link: string): number {
  try {
    const url = new URL(link.trim());
    const t = url.searchParams.get('t') ?? url.searchParams.get('start');
    if (!t) return 0;
    if (/^\d+$/.test(t)) return Number(t);
    const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
  } catch {
    return 0;
  }
}

/**
 * Plays a song's YouTube video in a window on the site, instead of sending the
 * visitor off to YouTube. Uses youtube-nocookie.com, so YouTube sets no cookies
 * until the visitor presses play.
 */
export default function YouTubePlayer({ link, title, onClose }: {
  link: string;
  title: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const id = youTubeId(link);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  if (!id) return null;
  const start = startSeconds(link);
  const src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${start ? `&start=${start}` : ''}`;

  return (
    <div
      className="native-flex fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-3xl" onClick={e => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between gap-3 text-white">
          <h2 className="truncate text-base font-semibold">{title}</h2>
          <div className="flex shrink-0 items-center gap-1">
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-white/80 hover:bg-white/10 hover:text-white"
            >
              <ExternalLink size={15} aria-hidden /> {t('songs.open_youtube')}
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('songs.close_player')}
              className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
            >
              <X size={20} aria-hidden />
            </button>
          </div>
        </div>
        <div className="aspect-video overflow-hidden rounded-xl bg-black shadow-2xl">
          <iframe
            src={src}
            title={title}
            className="h-full w-full"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      </div>
    </div>
  );
}
