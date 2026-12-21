import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Song, SongFilters, RawSongFromSupabase } from '../types/song.ts';
import { supabase } from '../supabaseClient.ts';
import SongFiltersComponent from '../components/SongFilters.tsx';
import Modal from '../components/Modal.tsx';
import SongForm from '../components/SongForm.tsx';
import Export from '../components/Export.tsx';
import { Tooltip } from 'react-tooltip';
import TagList from '../components/TagList.tsx';
import ManageSite from '../components/ManageSite.tsx';
import { useTranslation } from 'react-i18next';
import Pagination from '../components/Pagination.tsx';
import Checkbox from '../components/Checkbox.tsx'
import YouTubeIcon from '@mui/icons-material/YouTube';
import AudioFileIcon from '@mui/icons-material/AudioFile';
import EditIcon from '@mui/icons-material/Edit';
import AddIcon from '@mui/icons-material/Add';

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
  const [songsPerPage, setSongsPerPage] = useState(5); // default 5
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
  const [isManageSiteModalOpen, setIsManageSiteModalOpen] = useState(false);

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

  return (
    <div className="p-4 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center mb-4 sm:mb-6">
        {/* title */}
        <h1 className="text-xl sm:text-2xl font-bold hidden sm:block">
          {t('songs.songs_table')}
        </h1>

        {/* buttons */}
        <div className="flex flex-wrap justify-center gap-2 mt-2 sm:mt-0 sm:justify-end">
          {/* Export button */}
          <button
            type="button"
            data-tooltip-id="exportTip"
            onClick={() => setIsExportModalOpen(true)}
            className="btn btn-secondary rounded-full w-12 h-12 flex items-center justify-center">
            <AudioFileIcon />
          </button>
          <Tooltip id="exportTip" place="top" content={t('songs.export_tooltip')} />
          {/* Add Song Button */}
          <button
            type="button"
            onClick={() => setIsEditSongModalOpen(true)}
            className="btn btn-secondary rounded-full w-12 h-12 flex items-center justify-center"
            data-tooltip-id="addTip">
            <AddIcon />
          </button>
          <Tooltip id="addTip" place="top" content={t('songs.add_tooltip')} />
          <button
            type="button"
            onClick={() => setIsManageSiteModalOpen(true)}
            className="btn btn-secondary rounded-full w-12 h-12 flex items-center justify-center"
            data-tooltip-id="manageTip">
            <EditIcon />
          </button>
          <Tooltip id="manageTip" place="top" content={t('songs.manage_tooltip')} />
        </div>
      </div>
      <SongFiltersComponent
        filters={currentFilters}
        onFilterChange={handleFiltersChange}
      />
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
      {/* Manage Site Modal */}
      <Modal
        isOpen={isManageSiteModalOpen}
        onClose={() => setIsManageSiteModalOpen(false)}
        title={t('songs.manage_site')}
      >
        <ManageSite onSave={() => {
          setIsManageSiteModalOpen(false);
          fetchSongs(currentFilters, currentPage, songsPerPage);
        }} />
      </Modal>
      {/* Modern Tailwind Table */}
      {isLoading && (
        <div className="absolute inset-0 bg-white/50 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-[var(--color-primary)] border-t-transparent rounded-full animate-[spin_0.6s_linear_infinite]"></div>
        </div>
      )}
      <div className="relative overflow-x-auto shadow-md sm:rounded-lg">
        <table className="min-w-full table-auto text-sm text-left text-gray-500">
          <thead className="text-xs text-gray-700 uppercase bg-gray-50">
            <tr>
              <th scope="col" className="px-6 py-3">{t('songs.title')}</th>
              <th scope="col" className="hidden sm:table-cell px-6 py-3">{t('songs.artists')}</th>
              <th scope="col" className="hidden sm:table-cell px-6 py-3">{t('songs.authors')}</th>
              <th scope="col" className="hidden sm:table-cell px-6 py-3">{t('songs.keywords')}</th>
              <th scope="col" className="hidden sm:table-cell px-6 py-3">{t('songs.genres')}</th>
              <th scope="col" className="hidden sm:table-cell px-6 py-3">{t('songs.lyrics')}</th>
              <th scope="col" className="hidden sm:table-cell px-6 py-3">{t('songs.year')}</th>
              <th scope="col" className="px-6 py-3">{t('songs.link')}</th>
              <th scope="col" className="px-6 py-3 cursor-pointer hover:bg-gray-100 hover:text-[var(--color-primary)]" data-tooltip-id="selectAllTip" onClick={() => handleSelectAllSongs()}>{t('songs.select')}</th>
            </tr>
          </thead>

          <tbody>
            {songs.map(song => (
              <tr
                key={song.id}
                className="bg-white border-b hover:bg-gray-50 cursor-pointer"
                onClick={() => handleEditSong(song)}
              >                <td className="px-6 py-4 font-medium text-gray-900 whitespace-nowrap">{song.title}</td>
                <td className="px-6 py-4 hidden sm:table-cell min-w-[13rem]">
                  {song.performances?.length ? (
                    <ul className="divide-y divide-dashed divide-gray-200">
                      {song.performances.map(performance => (
                        <li key={performance.id} className="flex flex-wrap items-center gap-1 py-1 first:pt-0 last:pb-0 whitespace-nowrap">
                          {performance.artists.map((artist, i) => (
                            <React.Fragment key={artist.id}>
                              {i > 0 && <span className="text-xs text-gray-400">+</span>}
                              <TagList items={[artist.name]} clickable={true} onClick={handleArtistClick} />
                            </React.Fragment>
                          ))}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <TagList items={song.artists} clickable={true} onClick={handleArtistClick} />
                  )}
                </td>
                <td className="hidden sm:table-cell px-6 py-4">
                  <TagList items={song.authors} colorClass="bg-green-100 text-green-800" clickable={true} onClick={handleAuthorClick} />
                </td>
                <td className="px-6 py-4 hidden sm:table-cell">
                  <TagList items={song.keywords} colorClass="bg-pink-100 text-pink-800" clickable={true} onClick={handleKeywordClick} />
                </td>
                <td className="px-6 py-4 hidden sm:table-cell">
                  <TagList items={song.genres} colorClass="bg-yellow-100 text-yellow-800" />
                </td>
                <td className="px-6 py-4 truncate max-w-xs hidden sm:table-cell">{song.lyrics}</td>
                <td className="px-6 py-4 hidden sm:table-cell">{song.year}</td>
                <td className="px-6 py-4"><a href={song.link}
                  className="text-[var(--color-primary)] hover:underline" target="_blank" rel="noopener noreferrer">
                  {song.link ? <YouTubeIcon style={{ color: 'red' }} /> : ''}</a></td>
                <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    id={`song-${song.id}`}
                    checked={selectedSongs.some((s) => s.id === song.id)}
                    onChange={() => handleSelectSong(song)}
                  />



                  {/* <label key={song.id} className="inline-flex items-center">
                    <input
                      type="checkbox"
                      className="checkbox-base"
                      checked={selectedSongs.some(s => s.id === song.id)}
                      onClick={e => e.stopPropagation()}
                      onChange={() => handleSelectSong(song)}
                    />

                  </label> */}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Tooltip id="selectAllTip" place="top" content={selectedSongs.length === songs.length ? t('songs.cancel_selection') : t('songs.select_all_songs')} />

      </div>
      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={totalSongs}
        pageSize={songsPerPage}
        onPageChange={handlePageChange}
        onPageSizeChange={(newSize: number) => {
          setSongsPerPage(newSize);
          setCurrentPage(1);
          fetchSongs(currentFilters, 1, newSize);
        }}
      />

    </div>
  );
}

export default AdminPage;