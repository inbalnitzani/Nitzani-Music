import React, { useState, useEffect } from 'react';
import type { Song } from '../types/song.ts';
import { supabase } from '../supabaseClient.ts';
import AsyncSelect from 'react-select/async';
import type { MultiValue } from 'react-select';
import { useTranslation } from 'react-i18next';
import Rating from '@mui/material/Rating';
import Switch from '@mui/material/Switch';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Typography from '@mui/material/Typography';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'; import Stack from '@mui/material/Stack';
import DeleteIcon from '@mui/icons-material/Delete';

type SongFormProps = {
  onClose: () => void;
  onSuccess: () => void;
  song?: Song & { song_artists?: { artist_id: string }[], song_authors?: { author_id: string }[], song_keywords?: { keyword_id: string }[], song_genres?: { genre_id: string }[] };
};

type ArtistOption = {
  value: string;
  label: string;
};

// A performance being edited: `id` is set once it exists in the database
type PerformanceDraft = {
  key: string;
  id?: number;
  artists: ArtistOption[];
};

let draftKey = 0;
const newDraftKey = () => `draft-${++draftKey}`;

const SongForm: React.FC<SongFormProps> = ({
  onClose,
  onSuccess,
  song
}) => {
  const { t } = useTranslation();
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
  const isEditMode = !!song;
  const [formData, setFormData] = useState<Partial<Song>>({
    title: song?.title || '',
    lyrics: song?.lyrics || '',
    year: song?.year || undefined,
    link: song?.link || '',
    is_free: parseBoolean(song?.is_free as unknown),
    score: song?.score || 0
  });
  // Performances as loaded from the database (to diff against on save) and as edited
  const [savedPerformances, setSavedPerformances] = useState<PerformanceDraft[]>([]);
  const [performances, setPerformances] = useState<PerformanceDraft[]>([]);
  const [selectedAuthorOptions, setSelectedAuthorOptions] = useState<ArtistOption[]>([]);
  const [selectedKeywordOptions, setSelectedKeywordOptions] = useState<ArtistOption[]>([]);
  const [selectedGenreOptions, setSelectedGenreOptions] = useState<ArtistOption[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = React.useState<string | false>(false);


  // Load this song's performances fresh from the database, so saving diffs
  // against what is really stored (the song passed in may be a cached copy)
  useEffect(() => {
    if (!isEditMode || !song?.id) {
      const empty = [{ key: newDraftKey(), artists: [] }];
      setSavedPerformances([]);
      setPerformances(empty);
      return;
    }
    (async () => {
      const { data, error } = await supabase
        .from('performances')
        .select('id, performance_artists(artist_id, artists(id, name))')
        .eq('song_id', song.id)
        .order('id');
      if (error) {
        console.error('Error loading performances:', error);
        return;
      }
      const loaded: PerformanceDraft[] = (data || []).map(p => ({
        key: `perf-${p.id}`,
        id: p.id as number,
        artists: ((p.performance_artists || []) as unknown as { artists: { id: string; name: string } | null }[])
          .map(pa => pa.artists)
          .filter((a): a is { id: string; name: string } => Boolean(a))
          .map(a => ({ value: String(a.id), label: a.name })),
      }));
      setSavedPerformances(loaded);
      setPerformances(loaded.length ? loaded : [{ key: newDraftKey(), artists: [] }]);
    })();
  }, [isEditMode, song?.id]);

  useEffect(() => {
    if (isEditMode && song?.song_authors) {
      const ids = song.song_authors.map(sa => sa.author_id);
      if (ids.length > 0) {
        (async () => {
          const { data } = await supabase.from('authors').select('id, name').in('id', ids);
          setSelectedAuthorOptions((data || []).map(a => ({ value: a.id, label: a.name })));
        })();
      }
    }
    if (isEditMode && song?.song_keywords) {
      const ids = song.song_keywords.map(sk => sk.keyword_id);
      if (ids.length > 0) {
        (async () => {
          const { data } = await supabase.from('keywords').select('id, name').in('id', ids);
          setSelectedKeywordOptions((data || []).map(k => ({ value: k.id, label: k.name })));
        })();
      }
    }
    if (isEditMode && song?.song_genres) {
      const ids = (song.song_genres as { genre_id: string }[]).map(sg => sg.genre_id);
      if (ids.length > 0) {
        (async () => {
          const { data } = await supabase.from('genres').select('id, name').in('id', ids);
          setSelectedGenreOptions((data || []).map(g => ({ value: g.id, label: g.name })));
        })();
      }
    }
  }, [isEditMode, song?.id, song?.song_authors, song?.song_keywords, song?.song_genres]);

  // Keep selected options strictly ID-based; do not preload by names

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      const formDataToSend = formData;

      let songId: string;

      if (isEditMode) {
        const { data, error: updateError } = await supabase
          .from('songs')
          .update(formDataToSend)
          .eq('id', song?.id)
          .select('id')
          .single();
        if (updateError)
          throw new Error('Failed to update song');
        songId = data.id;
      } else {
        const { data, error: insertError } = await supabase
          .from('songs')
          .insert(formDataToSend)
          .select('id')
          .single();
        if (insertError)
          throw new Error('Failed to create song');
        songId = data.id;
      }

      // Performances; a database trigger keeps song_artists in step with them
      await savePerformances(songId);

      // Handle authors through song_authors table
      {
        const { error: delAuthorsErr } = await supabase
          .from('song_authors')
          .delete()
          .eq('song_id', songId);
        if (delAuthorsErr) throw delAuthorsErr;

        const uniqueAuthorIds = Array.from(new Set(selectedAuthorOptions.map(a => a.value)));
        if (uniqueAuthorIds.length > 0) {
          const songAuthorsData = uniqueAuthorIds.map(authorId => ({
            song_id: songId,
            author_id: authorId,
          }));
          const { error: insAuthorsErr } = await supabase
            .from('song_authors')
            .insert(songAuthorsData);
          if (insAuthorsErr) throw insAuthorsErr;
        }
      }

      // Handle keywords through song_keywords table
      {
        const { error: delKeywordsErr } = await supabase
          .from('song_keywords')
          .delete()
          .eq('song_id', songId);
        if (delKeywordsErr) throw delKeywordsErr;

        const uniqueKeywordIds = Array.from(new Set(selectedKeywordOptions.map(k => k.value)));
        if (uniqueKeywordIds.length > 0) {
          const songKeywordsData = uniqueKeywordIds.map(keywordId => ({
            song_id: songId,
            keyword_id: keywordId
          }));
          const { error: insKeywordsErr } = await supabase
            .from('song_keywords')
            .insert(songKeywordsData);
          if (insKeywordsErr) throw insKeywordsErr;
        }
      }

      // Handle genres through song_genres table
      {
        const { error: delGenresErr } = await supabase
          .from('song_genres')
          .delete()
          .eq('song_id', songId);
        if (delGenresErr) throw delGenresErr;

        const uniqueGenreIds = Array.from(new Set(selectedGenreOptions.map(g => g.value)));
        if (uniqueGenreIds.length > 0) {
          const songGenresData = uniqueGenreIds.map(genreId => ({
            song_id: songId,
            genre_id: genreId
          }));
          const { error: insGenresErr } = await supabase
            .from('song_genres')
            .insert(songGenresData);
          if (insGenresErr) throw insGenresErr;
        }
      }

      // Refresh the song's Song Finder embedding. Not awaited: a failure only leaves it
      // for the "Index songs" backfill in Manage Site, so it shouldn't block the save.
      supabase.functions
        .invoke('embed-songs', { body: { song_ids: [Number(songId)] } })
        .then(({ error }) => { if (error) console.error('Failed to index song for Song Finder:', error); });

      onSuccess();
      onClose();
    } catch (err) {
      setError(isEditMode ? 'Failed to update song' : 'Failed to create song');
      console.error('Error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  /** Writes the edited performances: deletes removed ones, adds new ones, and updates artists. */
  const savePerformances = async (songId: string) => {
    const artistIds = (p: PerformanceDraft) => [...new Set(p.artists.map(a => a.value))];
    const kept = performances.filter(p => artistIds(p).length > 0);
    const keptIds = new Set(kept.filter(p => p.id).map(p => p.id));

    // Performances removed in the form, or left with no artists
    const removed = savedPerformances.filter(p => !keptIds.has(p.id)).map(p => p.id!);
    if (removed.length) {
      const { error } = await supabase.from('performances').delete().in('id', removed);
      if (error) throw error;
    }

    for (const performance of kept) {
      const wanted = artistIds(performance);
      if (!performance.id) {
        const { data, error } = await supabase
          .from('performances')
          .insert({ song_id: songId })
          .select('id')
          .single();
        if (error) throw error;
        const { error: artistsError } = await supabase
          .from('performance_artists')
          .insert(wanted.map(artist_id => ({ performance_id: data.id, song_id: songId, artist_id })));
        if (artistsError) throw artistsError;
        continue;
      }

      const before = artistIds(savedPerformances.find(p => p.id === performance.id) ?? { key: '', artists: [] });
      const toRemove = before.filter(id => !wanted.includes(id));
      const toAdd = wanted.filter(id => !before.includes(id));
      if (toRemove.length) {
        const { error } = await supabase
          .from('performance_artists')
          .delete()
          .eq('performance_id', performance.id)
          .in('artist_id', toRemove);
        if (error) throw error;
      }
      if (toAdd.length) {
        const { error } = await supabase
          .from('performance_artists')
          .insert(toAdd.map(artist_id => ({ performance_id: performance.id, song_id: songId, artist_id })));
        if (error) throw error;
      }
    }
  };

  type NamedInput = { name: string; value: string };
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const el = e.currentTarget as unknown as NamedInput;
    const fieldName = el.name as keyof Partial<Song>;
    let fieldValue = el.value as unknown as Partial<Song>[keyof Partial<Song>];
    // year is an integer column: send null for an empty field, a number otherwise
    if (fieldName === 'year') {
      fieldValue = (el.value === '' ? null : Number(el.value)) as unknown as Partial<Song>[keyof Partial<Song>];
    }
    setFormData(prev => ({ ...prev, [fieldName]: fieldValue }));
  };

  const dedupeOptions = (options: ArtistOption[]): ArtistOption[] => {
    const seen = new Set<string>();
    return options.filter(opt => {
      if (seen.has(opt.value)) return false;
      seen.add(opt.value);
      return true;
    });
  };

  const updatePerformance = (key: string, selected: MultiValue<ArtistOption>) => {
    const artists = dedupeOptions((selected as ArtistOption[]).filter(Boolean));
    setPerformances(prev => prev.map(p => (p.key === key ? { ...p, artists } : p)));
  };
  const addPerformance = () => setPerformances(prev => [...prev, { key: newDraftKey(), artists: [] }]);
  const removePerformance = (key: string) => setPerformances(prev => prev.filter(p => p.key !== key));

  // Async load options for artist search
  const loadArtistOptions = async (inputValue: string) => {
    if (!inputValue) return [];
    const { data, error } = await supabase
      .from('artists')
      .select('id, name')
      .ilike('name', `%${inputValue}%`)
      .order('name')
      .limit(20);
    if (error) return [];
    return (data || []).map((a: { id: string; name: string }) => ({ value: a.id, label: a.name }));
  };

  const loadAuthorOptions = async (inputValue: string) => {
    if (!inputValue) return [];
    const { data } = await supabase.from('authors').select('id, name').ilike('name', `%${inputValue}%`).order('name').limit(20);
    return (data || []).map(a => ({ value: a.id, label: a.name }));
  };

  const loadKeywordOptions = async (inputValue: string) => {
    if (!inputValue) return [];
    const { data } = await supabase.from('keywords').select('id, name').ilike('name', `%${inputValue}%`).order('name').limit(20);
    return (data || []).map(k => ({ value: k.id, label: k.name }));
  };

  const loadGenreOptions = async (inputValue: string) => {
    if (!inputValue) return [];
    const { data } = await supabase.from('genres').select('id, name').ilike('name', `%${inputValue}%`).order('name').limit(20);
    return (data || []).map(g => ({ value: g.id, label: g.name }));
  };

  const handleDelete = async () => {
    try {
      await supabase.from('songs').delete().eq('id', song?.id);
      onSuccess();
      onClose();
    } catch (error) {
      console.error('Error deleting song:', error);
      setError('Failed to delete song');
    }
  };

  const handleAccordionChange =
    (panel: string) => (_event: React.SyntheticEvent, isExpanded: boolean) => {
      setExpanded(isExpanded ? panel : false);
    };

  return (
    <div className="w-full max-w-full sm:max-w-3xl md:max-w-4xl mx-auto px-2 sm:px-0">
      <form onSubmit={handleSubmit} className="">
        {error && (
          <div className="p-3 bg-red-50 text-red-500 rounded-md text-sm">
            {error}
          </div>
        )}
        {/* Title and Link */}
        <Accordion expanded={expanded === 'panel1'} onChange={handleAccordionChange('panel1')}>
          <AccordionSummary
            expandIcon={<ExpandMoreIcon />}
            aria-controls="panel1bh-content"
            id="panel1bh-header"
          >
            <Typography component="span" sx={{ width: '33%', flexShrink: 0 }}>
              {t('song_form.title_and_link')}
            </Typography>

          </AccordionSummary>
          <AccordionDetails>
            <div className="grid grid-cols-1  gap-4 sm:gap-6">
              <div>
                <label htmlFor="title" className="block text-sm font-medium text-gray-700">{t('song_form.title')}</label>
                <input
                  type="text"
                  id="title"
                  name="title"
                  value={formData.title || ''}
                  onChange={handleChange}
                  className="mt-1 block w-full rounded-md border-gray-300 bg-gray-50 shadow-sm focus:border-[var(--color-primary)] focus:ring-[var(--color-primary)] text-base py-2.5 px-3 leading-normal"
                />
              </div>
              <div>
                <label htmlFor="link" className="block text-sm font-medium text-gray-700">{t('song_form.link')}</label>
                <input
                  type="url"
                  id="link"
                  name="link"
                  value={formData.link || ''}
                  onChange={handleChange}
                  className="mt-1 block w-full rounded-md border-gray-300 bg-gray-50 shadow-sm focus:border-[var(--color-primary)] focus:ring-[var(--color-primary)] text-base py-2.5 px-3 leading-normal"
                />
              </div>
            </div>
          </AccordionDetails>
        </Accordion>

        {/* Artist, Authors, Genres, Keywords */}
        <Accordion expanded={expanded === 'panel2'} onChange={handleAccordionChange('panel2')}>
          <AccordionSummary
            expandIcon={<ExpandMoreIcon />}
            aria-controls="panel2bh-content"
            id="panel2bh-header"
          >
            <Typography component="span" sx={{  flexShrink: 0 }}>
              {t('song_form.artist_authors_genres_keywords')}
            </Typography>

          </AccordionSummary>
          <AccordionDetails>
            <div>
              <label className="block text-sm font-medium text-gray-700">{t('song_form.performances')}</label>
              <p className="text-xs text-gray-500 mb-2">{t('song_form.performances_help')}</p>
              <div className="space-y-2">
                {performances.map((performance, index) => (
                  <div key={performance.key} className="flex items-start gap-2">
                    <span className="mt-2 w-6 shrink-0 text-xs text-gray-500">{index + 1}.</span>
                    <AsyncSelect
                      isMulti
                      loadOptions={loadArtistOptions}
                      value={performance.artists}
                      onChange={selected => updatePerformance(performance.key, selected)}
                      className="flex-1"
                      classNamePrefix="tagselect"
                      placeholder={t('song_form.search_and_select_artists')}
                      menuPosition="fixed"
                      styles={{ menuPortal: (base) => ({ ...base, zIndex: 60 }) }}
                      isClearable
                      isSearchable
                    />
                    <button
                      type="button"
                      onClick={() => removePerformance(performance.key)}
                      className="mt-1 p-1.5 rounded-full text-gray-400 hover:text-red-600 hover:bg-red-50"
                      title={t('song_form.remove_performance')}
                      aria-label={t('song_form.remove_performance')}
                    >
                      <DeleteIcon fontSize="small" />
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={addPerformance}
                className="mt-2 text-sm font-medium text-[var(--color-primary)] hover:underline"
              >
                + {t('song_form.add_performance')}
              </button>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">{t('song_form.authors')}</label>
              <AsyncSelect
                isMulti
                loadOptions={loadAuthorOptions}
                value={selectedAuthorOptions}
                onChange={opts => setSelectedAuthorOptions(dedupeOptions((opts as ArtistOption[]) || []))}
                className="mt-1"
                classNamePrefix="tagselect"
                placeholder={t('song_form.search_and_select_authors')}
                menuPosition="fixed"
                styles={{ menuPortal: (base) => ({ ...base, zIndex: 60 }) }}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">{t('song_form.genres')}</label>
              <AsyncSelect
                isMulti
                loadOptions={loadGenreOptions}
                value={selectedGenreOptions}
                onChange={opts => setSelectedGenreOptions(dedupeOptions((opts as ArtistOption[]) || []))}
                className="mt-1"
                classNamePrefix="tagselect"
                placeholder={t('song_form.search_and_select_genres')}
                menuPosition="fixed"
                styles={{ menuPortal: (base) => ({ ...base, zIndex: 60 }) }}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">{t('song_form.keywords')}</label>
              <AsyncSelect
                isMulti
                loadOptions={loadKeywordOptions}
                value={selectedKeywordOptions}
                onChange={opts => setSelectedKeywordOptions(dedupeOptions((opts as ArtistOption[]) || []))}
                className="mt-1"
                classNamePrefix="tagselect"
                placeholder={t('song_form.search_and_select_keywords')}
              />
            </div>

          </AccordionDetails>
        </Accordion>

        {/* Lyrics */}
        <Accordion expanded={expanded === 'panel3'} onChange={handleAccordionChange('panel3')}>
          <AccordionSummary
            expandIcon={<ExpandMoreIcon />}
            aria-controls="panel3bh-content"
            id="panel3bh-header"
          >
            <Typography component="span" sx={{ width: '33%', flexShrink: 0 }}>
                {t('song_form.lyrics')}
            </Typography>

          </AccordionSummary>
          <AccordionDetails>

            <div>
              <textarea
                id="lyrics"
                name="lyrics"
                rows={10}
                value={formData.lyrics || ''}
                onChange={handleChange}
                className="mt-1 block w-full rounded-md border-gray-300 bg-gray-50 shadow-sm focus:border-[var(--color-primary)] focus:ring-[var(--color-primary)] text-base py-2.5 px-3 leading-normal"
              />
            </div>
          </AccordionDetails>
        </Accordion>
         
         {/* Year, Score, Free */}
        <Accordion expanded={expanded === 'panel4'} onChange={handleAccordionChange('panel4')}>
          <AccordionSummary
            expandIcon={<ExpandMoreIcon />}
            aria-controls="panel4bh-content"
            id="panel4bh-header"
          >
            <Typography component="span" sx={{ width: '33%', flexShrink: 0 }}>
                  {t('song_form.year_score_free')}
            </Typography>
          </AccordionSummary>
          <AccordionDetails>
  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label htmlFor="year" className="block text-sm font-medium text-gray-700">{t('song_form.year')}</label>
            <input
              type="number"
              id="year"
              name="year"
              value={formData.year || ''}
              onChange={handleChange}
              min="1900"
              max="2030"
              className="mt-1 block w-full rounded-md border-gray-300 bg-gray-50 shadow-sm focus:border-[var(--color-primary)] focus:ring-[var(--color-primary)] text-base py-2.5 px-3 leading-normal"
            />
          </div>

          <div>
            <label htmlFor="score" className="block text-sm font-medium text-gray-700">{t('song_form.score')}</label>
            <Rating
              name="score"
              value={formData.score || 0}
              onChange={(_, newValue) => {
                setFormData({ ...formData, score: newValue || 0 });
              }}
              max={3}
              size="large"
            />
          </div>
          <div className="flex items-center ">
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography>{t('song_form.not_free')}</Typography>
              <Switch inputProps={{ 'aria-label': 'ant design' }} id="is_free" name="is_free"
                checked={!!formData.is_free}
                onChange={(_, checked) => setFormData({ ...formData, is_free: checked })}
              />
              <Typography>{t('song_form.free')}</Typography>
            </Stack>
          </div>
        </div>

          </AccordionDetails>
        </Accordion>





      
        {/* Actions */}
        <div className="flex flex-row-reverse justify-between items-center gap-4 pt-6">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn btn-secondary"
            >
              {t('song_form.cancel')}
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="btn btn-primary"
            >
              {isLoading ? (isEditMode ? t('song_form.saving') : t('song_form.creating')) : (isEditMode ? t('song_form.save_changes') : t('song_form.create_song'))}
            </button>

          </div>
          {isEditMode && (
            <button
              type="button"
              onClick={handleDelete}
              className="btn btn-danger"
              disabled={isLoading}
            >
              {isLoading ? t('song_form.deleting') : <DeleteIcon />}
            </button>
          )}
        </div>
      </form>
    </div>
  );
};

export default SongForm;