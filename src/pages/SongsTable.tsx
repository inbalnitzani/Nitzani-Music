import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Song, SongFilters, RawSongFromSupabase } from '../types/song.ts';
import { supabase } from '../supabaseClient.ts';
import SongFiltersComponent from '../components/SongFilters.tsx';
import Modal from '../components/Modal.tsx';
import SongForm from '../components/SongForm.tsx';
import Export from '../components/Export.tsx';
import TagList from '../components/TagList.tsx';
import { useTranslation } from 'react-i18next';
import TableFooter from '../components/TableFooter.tsx';
import YouTubeIcon from '@mui/icons-material/YouTube';
import YouTubePlayer, { youTubeId } from '../components/YouTubePlayer';
import { Download, Pencil, Plus } from 'lucide-react';

// Soft badges with a thin ring, one colour per kind of tag
const TAG_COLORS = {
  author: 'bg-green-50 text-green-800 ring-green-700/15',
  keyword: 'bg-pink-50 text-pink-800 ring-pink-700/15',
  genre: 'bg-amber-50 text-amber-800 ring-amber-700/15',
};

const AdminPage: React.FC = () => {
  const parseBoolean = (value: unknown): boolean => {
    if (value === true) return true;
    if (value === false) return false;
    if (typeof value === 'number') return value === 1;
    if (typeof value === 'string') {
      const v = value.trim().toLowerCase();
      if (v === 'true' || v === '1') return true;
      if (v === 'false' || v === '0' || v === '') return false;
    }
    return false;
  };
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [songsPerPage, setSongsPerPage] = useState(20);
  const [playing, setPlaying] = useState<{ link: string; title: string } | null>(null);
  const [songs, setSongs] = useState<Song[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [isEditSongModalOpen, setIsEditSongModalOpen] = useState(() => {
    const saved = localStorage.getItem('isEditSongModalOpen');
    return saved ? JSON.parse(saved) : false;
  });
  const [isExportModalOpen, setIsExportModalOpen] = useState(() => {
    const saved = localStorage.getItem('isExportModalOpen');
    return saved ? JSON.parse(saved) : false;
  });
  const [totalSongs, setTotalSongs] = useState(0);
  const [selectedSongForEdit, setSelectedSongForEdit] = useState<Song | null>(() => {
    const saved = localStorage.getItem('selectedSongForEdit');
    return saved ? JSON.parse(saved) : null;
  });
  const [selectedSongs, setSelectedSongs] = useState<Song[]>(() => {
    const saved = localStorage.getItem('selectedSongs');
    return saved ? JSON.parse(saved) : [];
  });
  const getFiltersFromParams = () => {
    return {
      authors: searchParams.get('authors') ? searchParams.get('authors')!.split(',').filter(Boolean) : [],
      keywords: searchParams.get('keywords') ? searchParams.get('keywords')!.split(',').filter(Boolean) : [],
      artists: searchParams.get('artists') ? searchParams.get('artists')!.split(',').filter(Boolean) : [],
      searchText: searchParams.get('searchText') || ''
    };
  };
  const [currentFilters, setCurrentFilters] = useState<SongFilters>(getFiltersFromParams());

  // Fetch songs
  const fetchSongs = async (filters: SongFilters, page: number, pageSize = songsPerPage) => {
    try {
      setIsLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Calculate range for pagination
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      
      console.log(`Fetching page ${page}: range ${from}-${to}, pageSize: ${pageSize}`);

      // Always use left joins to get all relationships
      const artistJoin = 'song_artists(artist_id, artists (id, name))';
      const authorJoin = 'song_authors(author_id, authors (id, name))';
      const keywordJoin = 'song_keywords(keyword_id, keywords (id, name))';
      const genreJoin = 'song_genres(genre_id, genres (id, name))';
      const performanceJoin = 'performances(id, performance_artists(artist_id, artists (id, name)))';

      const selectString = `*, ${artistJoin}, ${authorJoin}, ${keywordJoin}, ${genreJoin}, ${performanceJoin}`;

      // Filter and paginate on the server: filter_songs returns this page's ids (by score)
      // and the total. Fetching every song and filtering here only ever saw the first
      // 1,000 rows, the most the API returns in one request.
      const nonEmpty = (values?: string[]) => (values && values.length > 0 ? values : null);
      const { data: page_, error: filterError } = await supabase.rpc('filter_songs', {
        search: filters.searchText || null,
        artist_names: nonEmpty(filters.artists),
        author_names: nonEmpty(filters.authors),
        keyword_names: nonEmpty(filters.keywords),
        genre_names: nonEmpty(filters.genres),
        page_offset: from,
        page_size: pageSize,
      });

      if (filterError) {
        console.error('Error filtering songs:', filterError);
        setSongs([]);
        setTotalSongs(0);
        setIsLoading(false);
        return;
      }

      const { ids: pageIds, total: totalFilteredSongs } = page_ as { ids: number[]; total: number };

      let songsData: unknown[] = [];
      if (pageIds.length > 0) {
        const { data: pageSongs, error: songsError } = await supabase
          .from('songs')
          .select(selectString)
          .in('id', pageIds);

        if (songsError) {
          console.error('Error fetching songs:', songsError);
          setSongs([]);
          setTotalSongs(0);
          setIsLoading(false);
          return;
        }

        // Keep filter_songs' order (score, then id)
        const position = new Map(pageIds.map((id, index) => [id, index]));
        songsData = [...(pageSongs ?? [])].sort(
          (a, b) => position.get((a as { id: number }).id)! - position.get((b as { id: number }).id)!,
        );
      }

      // Map for display, and also keep join-table IDs for editing
      if (Array.isArray(songsData) && songsData.length > 0) {
        // First, deduplicate songs by ID (joins can create duplicates)
        const uniqueSongs = new Map();
        (songsData as unknown as RawSongFromSupabase[]).forEach((song: RawSongFromSupabase) => {
          if (!uniqueSongs.has(song.id)) {
            uniqueSongs.set(song.id, song);
          } else {
            // Merge join data for songs that appear multiple times
            const existing = uniqueSongs.get(song.id);
            // Merge artists
            if (song.song_artists) {
              existing.song_artists = [...(existing.song_artists || []), ...song.song_artists];
            }
            // Merge authors
            if (song.song_authors) {
              existing.song_authors = [...(existing.song_authors || []), ...song.song_authors];
            }
            // Merge keywords
            if (song.song_keywords) {
              existing.song_keywords = [...(existing.song_keywords || []), ...song.song_keywords];
            }
            // Merge genres
            if (song.song_genres) {
              existing.song_genres = [...(existing.song_genres || []), ...song.song_genres];
            }
          }
        });

        const songsWithDetails = Array.from(uniqueSongs.values()).map((song: RawSongFromSupabase) => ({
          id: song.id,
          title: song.title,
          lyrics: song.lyrics,
          year: song.year == null ? null : Number(song.year),
          link: song.link,
          is_free: parseBoolean(song.is_free as unknown),
          score: Number(song.score),

          // Oldest performance first; artists in one performance sang it together
          performances: [...(song.performances || [])]
            .sort((a, b) => a.id - b.id)
            .map(p => ({
              id: p.id,
              artists: (p.performance_artists || [])
                .map(pa => pa.artists)
                .filter((a): a is { id: string; name: string } => Boolean(a?.name)),
            }))
            .filter(p => p.artists.length > 0),

          artists: [...new Set((song.song_artists || [])
            .map((sa: { artists?: { name?: string } | null }) => sa.artists?.name)
            .filter((name: string | undefined): name is string => Boolean(name)))],
          authors: [...new Set((song.song_authors || [])
            .map((sa: { authors?: { name?: string } | null }) => sa.authors?.name)
            .filter((name: string | undefined): name is string => Boolean(name)))],
          keywords: [...new Set((song.song_keywords || [])
            .map((sk: { keywords?: { name?: string } | null }) => sk.keywords?.name)
            .filter((name: string | undefined): name is string => Boolean(name)))],
          genres: [...new Set((song.song_genres || [])
            .map((sg: { genres?: { name?: string } | null }) => sg.genres?.name)
            .filter((name: string | undefined): name is string => Boolean(name)))],

          // Provide IDs for SongForm preload (deduplicated)
          song_artists: [...new Map(((song.song_artists as unknown as { artist_id: string }[]) || [])
            .map((sa) => ({ artist_id: sa.artist_id }))
            .map(item => [item.artist_id, item])).values()],
          song_authors: [...new Map(((song.song_authors as unknown as { author_id: string }[]) || [])
            .map((sa) => ({ author_id: sa.author_id }))
            .map(item => [item.author_id, item])).values()],
          song_keywords: [...new Map(((song.song_keywords as unknown as { keyword_id: string }[]) || [])
            .map((sk) => ({ keyword_id: sk.keyword_id }))
            .map(item => [item.keyword_id, item])).values()],
          song_genres: [...new Map(((song.song_genres as unknown as { genre_id: string }[]) || [])
            .map((sg) => ({ genre_id: sg.genre_id }))
            .map(item => [item.genre_id, item])).values()],
        }));

        setSongs(songsWithDetails as unknown as Song[]);
        console.log(`Page ${page} results (${songsWithDetails.length} unique songs):`, songsWithDetails.map(s => ({ id: s.id, title: s.title, score: s.score })));
      } else {
        setSongs([]);
        console.log(`Page ${page} results: No songs found`);
      }
      setTotalSongs(totalFilteredSongs);
      console.log(`Total filtered songs: ${totalFilteredSongs}`);
    } catch (err) {
      console.error('Error fetching songs:', err);
    } finally {
      setIsLoading(false);
    }
  };

  // Restore selected songs on mount
  useEffect(() => {
    const saved = localStorage.getItem('selectedSongs');
    if (saved) {
      setSelectedSongs(JSON.parse(saved));
    }
  }, []);

  // Save selected songs on change
  useEffect(() => {
    localStorage.setItem('selectedSongs', JSON.stringify(selectedSongs));
  }, [selectedSongs]);

  // Save modal states on change
  useEffect(() => {
    localStorage.setItem('isEditSongModalOpen', JSON.stringify(isEditSongModalOpen));
  }, [isEditSongModalOpen]);

  useEffect(() => {
    localStorage.setItem('isExportModalOpen', JSON.stringify(isExportModalOpen));
  }, [isExportModalOpen]);

  useEffect(() => {
    localStorage.setItem('selectedSongForEdit', JSON.stringify(selectedSongForEdit));
  }, [selectedSongForEdit]);

  // On mount or when searchParams change, update filters and fetch
  useEffect(() => {
    const filters = getFiltersFromParams();
    // Only update if filters actually changed
    const filtersChanged = JSON.stringify(filters) !== JSON.stringify(currentFilters);
    if (filtersChanged) {
      setCurrentFilters(filters);
      fetchSongs(filters, 1, songsPerPage);
    } else if (songs.length === 0) {
      // Only fetch if we don't have songs yet
      fetchSongs(filters, 1, songsPerPage);
    }
  }, [searchParams, songsPerPage]);

  const handleFiltersChange = (filters: SongFilters) => {
    setCurrentFilters(filters);
    setCurrentPage(1);
    // Update URL params
    const params: Record<string, string> = {};
    if ((filters.authors ?? []).length) params.authors = (filters.authors ?? []).join(',');
    if ((filters.keywords ?? []).length) params.keywords = (filters.keywords ?? []).join(',');
    if ((filters.artists ?? []).length) params.artists = (filters.artists ?? []).join(',');
    if (filters.searchText) params.searchText = filters.searchText;
    setSearchParams(params);
    // Immediately fetch with new filters
    fetchSongs(filters, 1, songsPerPage);
  };

  // handle pagination
  const handlePageChange = (newPage: number) => {
    console.log(`Page change requested: ${currentPage} -> ${newPage}, totalPages: ${totalPages}`);
    if (newPage >= 1 && newPage <= totalPages) {
      setCurrentPage(newPage);
      fetchSongs(currentFilters, newPage, songsPerPage);
    } else {
      console.log(`Invalid page change: ${newPage} (must be between 1 and ${totalPages})`);
    }
  };

  // handle close modal
  const handleCloseModal = () => {
    setIsEditSongModalOpen(false)
    setSelectedSongForEdit(null)
  }

  // handle create success
  const handleCreateSuccess = () => {
    fetchSongs(currentFilters, currentPage, songsPerPage)
    setIsEditSongModalOpen(false) // Close Create song Modal
    setSelectedSongForEdit(null)
  }

  // handle edit song
  const handleEditSong = (song: Song) => {
    setSelectedSongForEdit(song)
    setIsEditSongModalOpen(true)
  }

  // handle select song
  const handleSelectSong = (song: Song) => {
    if (selectedSongs.some(s => s.id === song.id)) {
      setSelectedSongs(selectedSongs.filter(s => s.id !== song.id))
    } else {
      setSelectedSongs([...selectedSongs, song])
    }
  }

  // handle select all songs
  const handleSelectAllSongs = () => {
    if (selectedSongs.length === songs.length) {
      setSelectedSongs([])
    } else {
      setSelectedSongs(songs)
    }
  }

  // handle artist click - add to artists filter
  const handleArtistClick = (artistName: string) => {
    const currentArtists = currentFilters.artists || [];
    if (!currentArtists.includes(artistName)) {
      const newArtists = [...currentArtists, artistName];
      const newFilters = { ...currentFilters, artists: newArtists };
      handleFiltersChange(newFilters);
    }
  }

  // handle author click - add to authors filter
  const handleAuthorClick = (authorName: string) => {
    const currentAuthors = currentFilters.authors || [];
    if (!currentAuthors.includes(authorName)) {
      const newAuthors = [...currentAuthors, authorName];
      const newFilters = { ...currentFilters, authors: newAuthors };
      handleFiltersChange(newFilters);
    }
  }

  // handle keyword click - add to keywords filter
  const handleKeywordClick = (keywordName: string) => {
    const currentKeywords = currentFilters.keywords || [];
    if (!currentKeywords.includes(keywordName)) {
      const newKeywords = [...currentKeywords, keywordName];
      const newFilters = { ...currentFilters, keywords: newKeywords };
      handleFiltersChange(newFilters);
    }
  }

  // handle genre click - add to genres filter
  // const handleGenreClick = (genreName: string) => {
  //   const currentGenres = currentFilters.genres || [];
  //   if (!currentGenres.includes(genreName)) {
  //     const newGenres = [...currentGenres, genreName];
  //     const newFilters = { ...currentFilters, genres: newGenres };
  //     handleFiltersChange(newFilters);
  //   }
  // }




  const totalPages = Math.ceil(totalSongs / songsPerPage)

  const allSelected = songs.length > 0 && songs.every(song => selectedSongs.some(s => s.id === song.id));
  const someSelected = !allSelected && songs.some(song => selectedSongs.some(s => s.id === song.id));
  const th = 'px-4 py-3 text-start text-xs font-medium text-[var(--color-muted)] whitespace-nowrap';
  const td = 'px-4 py-3 align-top';

  return (
    <div className="p-4 sm:p-8">
      {/* native-flex: lay out rows with plain dir="rtl", not the global reversed-flex rule */}
      <div className="native-flex bg-white border border-[var(--color-border)] rounded-2xl shadow-[0_1px_2px_rgb(23_20_18/0.04)]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[var(--color-border)]">
          <h1 className="text-lg font-semibold text-[var(--color-text)]">{t('songs.songs_table')}</h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsExportModalOpen(true)}
              disabled={selectedSongs.length === 0}
              title={selectedSongs.length === 0 ? t('songs.export_hint') : undefined}
              className="btn btn-secondary !px-3.5 !py-2 text-sm"
            >
              <Download size={16} aria-hidden />
              {t('songs.export')}{selectedSongs.length > 0 && ` (${selectedSongs.length})`}
            </button>
            <button
              type="button"
              onClick={() => setIsEditSongModalOpen(true)}
              className="btn btn-primary !px-3.5 !py-2 text-sm"
            >
              <Plus size={16} aria-hidden />
              {t('songs.add_song')}
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="px-5 py-3 border-b border-[var(--color-border)]">
          <SongFiltersComponent filters={currentFilters} onFilterChange={handleFiltersChange} />
        </div>

        {/* Table */}
        <div className="relative overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="border-b border-[var(--color-border)]">
              <tr>
                <th scope="col" className="ps-5 pe-2 py-3 w-10">
                  <input
                    type="checkbox"
                    aria-label={allSelected ? t('songs.cancel_selection') : t('songs.select_all_songs')}
                    title={allSelected ? t('songs.cancel_selection') : t('songs.select_all_songs')}
                    checked={allSelected}
                    ref={el => { if (el) el.indeterminate = someSelected; }}
                    onChange={handleSelectAllSongs}
                    className="h-4 w-4 cursor-pointer accent-[var(--color-primary)]"
                  />
                </th>
                <th scope="col" className={th}>{t('songs.title')}</th>
                <th scope="col" className={`${th} hidden sm:table-cell`}>{t('songs.artists')}</th>
                <th scope="col" className={`${th} hidden md:table-cell`}>{t('songs.authors')}</th>
                <th scope="col" className={`${th} hidden lg:table-cell`}>{t('songs.keywords')}</th>
                <th scope="col" className={`${th} hidden lg:table-cell`}>{t('songs.genres')}</th>
                <th scope="col" className={`${th} hidden xl:table-cell`}>{t('songs.lyrics')}</th>
                <th scope="col" className={`${th} hidden sm:table-cell`}>{t('songs.year')}</th>
                <th scope="col" className={th}>{t('songs.link')}</th>
                <th scope="col" className="pe-5 py-3 w-10"><span className="sr-only">{t('songs.edit_song')}</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {songs.map(song => {
                const selected = selectedSongs.some(s => s.id === song.id);
                return (
                  <tr
                    key={song.id}
                    className={`cursor-pointer transition-colors ${selected ? 'bg-[var(--color-primary-light)]/40' : 'hover:bg-[var(--color-bg)]/70'}`}
                    onClick={() => handleEditSong(song)}
                  >
                    <td className="ps-5 pe-2 py-3 align-top" onClick={e => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={song.title}
                        checked={selected}
                        onChange={() => handleSelectSong(song)}
                        className="h-4 w-4 mt-0.5 cursor-pointer accent-[var(--color-primary)]"
                      />
                    </td>
                    <td className={`${td} font-medium text-[var(--color-text)] min-w-[9rem]`}>{song.title}</td>
                    <td className={`${td} hidden sm:table-cell min-w-[12rem]`}>
                      {song.performances?.length ? (
                        <ul className="space-y-1.5">
                          {song.performances.map(performance => (
                            <li key={performance.id} className="flex flex-wrap items-center gap-1">
                              {performance.artists.map((artist, i) => (
                                <React.Fragment key={artist.id}>
                                  {i > 0 && <span className="text-xs text-[var(--color-muted)]">+</span>}
                                  <TagList items={[artist.name]} clickable onClick={handleArtistClick} />
                                </React.Fragment>
                              ))}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <TagList items={song.artists} clickable onClick={handleArtistClick} />
                      )}
                    </td>
                    <td className={`${td} hidden md:table-cell`}>
                      <TagList items={song.authors} colorClass={TAG_COLORS.author} max={3} clickable onClick={handleAuthorClick} />
                    </td>
                    <td className={`${td} hidden lg:table-cell min-w-[12rem]`}>
                      <TagList items={song.keywords} colorClass={TAG_COLORS.keyword} max={2} clickable onClick={handleKeywordClick} />
                    </td>
                    <td className={`${td} hidden lg:table-cell min-w-[9rem]`}>
                      <TagList items={song.genres} colorClass={TAG_COLORS.genre} max={2} />
                    </td>
                    <td className={`${td} hidden xl:table-cell text-[var(--color-muted)] max-w-[16rem] truncate`}>{song.lyrics}</td>
                    <td className={`${td} hidden sm:table-cell text-[var(--color-text-soft)] tabular-nums`}>{song.year}</td>
                    <td className={td} onClick={e => e.stopPropagation()}>
                      {song.link && (
                        youTubeId(song.link) ? (
                          <button type="button" onClick={() => setPlaying({ link: song.link!, title: song.title })}
                            aria-label={t('songs.listen_to', { title: song.title })}
                            title={t('songs.listen')}
                            className="inline-flex items-center rounded-md p-0.5 hover:bg-[var(--color-primary-light)]">
                            <YouTubeIcon style={{ color: '#e20a17', fontSize: 20 }} />
                          </button>
                        ) : (
                          <a href={song.link} target="_blank" rel="noopener noreferrer"
                            aria-label={t('songs.listen_to', { title: song.title })}
                            className="inline-flex items-center rounded-md p-0.5 hover:bg-[var(--color-primary-light)]">
                            <YouTubeIcon style={{ color: '#e20a17', fontSize: 20 }} />
                          </a>
                        )
                      )}
                    </td>
                    <td className="pe-5 py-3 align-top">
                      <button
                        type="button"
                        aria-label={t('songs.edit_song')}
                        title={t('songs.edit_song')}
                        onClick={e => { e.stopPropagation(); handleEditSong(song); }}
                        className="p-1 rounded-md text-[var(--color-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-bg)]"
                      >
                        <Pencil size={15} aria-hidden />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!isLoading && songs.length === 0 && (
                <tr><td colSpan={10} className="px-5 py-12 text-center text-[var(--color-muted)]">{t('songs.no_results')}</td></tr>
              )}
            </tbody>
          </table>
          {isLoading && (
            <div className="absolute inset-0 bg-white/50 flex items-center justify-center">
              <div className="w-6 h-6 border-2 border-[var(--color-primary)] border-t-transparent rounded-full animate-[spin_0.6s_linear_infinite]" />
            </div>
          )}
        </div>

        <div className="border-t border-[var(--color-border)]">
          <TableFooter
            page={currentPage}
            pageSize={songsPerPage}
            total={totalSongs}
            onPageChange={handlePageChange}
            pageSizeOptions={[10, 20, 50, 100]}
            onPageSizeChange={(newSize: number) => {
              setSongsPerPage(newSize);
              setCurrentPage(1);
              fetchSongs(currentFilters, 1, newSize);
            }}
          />
        </div>
      </div>

      {/* Edit Song Modal */}
      <Modal
        isOpen={isEditSongModalOpen}
        onClose={handleCloseModal}
        title={selectedSongForEdit ? t('songs.edit_song') : t('songs.create_song')}
      >
        <SongForm
          onClose={handleCloseModal}
          onSuccess={handleCreateSuccess}
          song={selectedSongForEdit || undefined}
        />
      </Modal>
      {/* Export Modal */}
      <Modal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        title={t('songs.export_songs')}
      >
        <Export songsForExport={selectedSongs} />
      </Modal>
      {playing && <YouTubePlayer link={playing.link} title={playing.title} onClose={() => setPlaying(null)} />}
    </div>
  );
}

export default AdminPage;