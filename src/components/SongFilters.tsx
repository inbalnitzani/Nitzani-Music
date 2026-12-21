import React from 'react';
import type { SongFilters } from '../types/song.ts';
import { supabase } from '../supabaseClient.ts';
import { useTranslation } from 'react-i18next';
import TextField from '@mui/material/TextField';
import Autocomplete from '@mui/material/Autocomplete';
import { Search } from 'lucide-react';

interface SongFiltersProps {
    filters: SongFilters;
    onFilterChange: (filters: SongFilters) => void;
}

const SongFiltersComponent: React.FC<SongFiltersProps> = ({
    filters = {},
    onFilterChange,
}) => {
    const { t } = useTranslation();

    // Artists Autocomplete state
    type Artist = { id: string; name: string };
    const [artistOptions, setArtistOptions] = React.useState<Artist[]>([]);
    const [artistLoading, setArtistLoading] = React.useState(false);
    const artistDebounceRef = React.useRef<NodeJS.Timeout | null>(null);

    const fetchTopArtists = React.useCallback(async () => {
        setArtistLoading(true);
        const { data, error } = await supabase
            .from('artists')
            .select('id, name')
            .order('name')
            .limit(20);
        if (!error) setArtistOptions((data as Artist[]) || []);
        setArtistLoading(false);
    }, []);

    // Authors Autocomplete state
    type Author = { id: string; name: string };
    const [authorOptions, setAuthorOptions] = React.useState<Author[]>([]);
    const [authorLoading, setAuthorLoading] = React.useState(false);
    const authorDebounceRef = React.useRef<NodeJS.Timeout | null>(null);

    const fetchTopAuthors = React.useCallback(async () => {
        setAuthorLoading(true);
        const { data, error } = await supabase
            .from('authors')
            .select('id, name')
            .order('name')
            .limit(20);
        if (!error) setAuthorOptions((data as Author[]) || []);
        setAuthorLoading(false);
    }, []);

    // Keywords Autocomplete state
    type Keyword = { id: string; name: string };
    const [keywordOptions, setKeywordOptions] = React.useState<Keyword[]>([]);
    const [keywordLoading, setKeywordLoading] = React.useState(false);
    const keywordDebounceRef = React.useRef<NodeJS.Timeout | null>(null);

    const fetchTopKeywords = React.useCallback(async () => {
        setKeywordLoading(true);
        const { data, error } = await supabase
            .from('keywords')
            .select('id, name')
            .order('name')
            .limit(20);
        if (!error) setKeywordOptions((data as Keyword[]) || []);
        setKeywordLoading(false);
    }, []);

    const handleSearchChange = (search: string) => {
        onFilterChange({ ...filters, searchText: search })
    }

    const handleClearFilters = () => {
        onFilterChange({
            authors: [],
            keywords: [],
            artists: [],
            searchText: ''
        })
    }

    const hasFilters = Boolean(
        filters?.searchText || filters?.authors?.length || filters?.artists?.length || filters?.keywords?.length
    );

    // Loaders for Autocomplete are defined inline in onInputChange

    return (
        <div className="flex flex-wrap items-start gap-3">
            <div className="grid flex-1 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Search */}
                <label className="relative block">
                    <span className="sr-only">{t('filters.search_placeholder')}</span>
                    <Search size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-[var(--color-muted)]" aria-hidden />
                    <input
                        type="search"
                        placeholder={t('filters.search_placeholder')}
                        value={filters?.searchText || ''}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleSearchChange(e.target.value)}
                        className="w-full h-10 ps-9 pe-3 text-sm border border-[var(--color-border)] rounded-lg bg-white focus:outline-none focus:border-[var(--color-primary)]"
                    />
                </label>

                {/* Authors */}
                <div >
                    <Autocomplete
                        multiple
                        freeSolo
                        size="small"
                        limitTags={2}
                        className="filter-field"
                        id="authors-autocomplete"
                        options={authorOptions}
                        loading={authorLoading}
                        value={filters?.authors?.map((n: string) => ({ id: '', name: n })) || []}
                        onChange={(_e, newValue) => {
                            onFilterChange({
                                ...filters,
                                authors: newValue.map(v => (typeof v === 'string' ? v : v.name))
                            });
                        }}
                        onOpen={fetchTopAuthors}
                        onInputChange={(_e, newInputValue, reason) => {
                            if (reason !== 'input') return;
                            if (authorDebounceRef.current) globalThis.clearTimeout(authorDebounceRef.current);
                            authorDebounceRef.current = globalThis.setTimeout(async () => {
                                if (!newInputValue) {
                                    setAuthorOptions([]);
                                    return;
                                }
                                setAuthorLoading(true);
                                const { data, error } = await supabase
                                    .from('authors')
                                    .select('id, name')
                                    .ilike('name', `%${newInputValue}%`)
                                    .order('name')
                                    .limit(20);
                                if (!error) setAuthorOptions((data as { id: string; name: string }[]) || []);
                                setAuthorLoading(false);
                            }, 250);
                        }}
                        getOptionLabel={(opt: string | { id: string; name: string }) => (typeof opt === 'string' ? opt : opt.name)}
                        isOptionEqualToValue={(opt, val) =>
                            (typeof opt === 'string' ? opt : opt.name) === (typeof val === 'string' ? val : val.name)
                        }
                        renderInput={(params) => (
                            <TextField
                                {...params}
                                size="small"
                                placeholder={params.InputProps.startAdornment ? undefined : t('filters.search_and_select_authors')}
                                inputProps={{ ...params.inputProps, 'aria-label': t('filters.search_and_select_authors') }}
                            />
                        )}
                    />
                </div>
                

                {/* Artists */}
                <div className="hidden sm:block">
                    <Autocomplete
                        multiple
                        freeSolo
                        size="small"
                        limitTags={2}
                        className="filter-field"
                        id="artists-autocomplete"
                        options={artistOptions}
                        loading={artistLoading}
                        value={filters?.artists?.map((n: string) => ({ id: '', name: n })) || []}
                        onChange={(_e, newValue) => {
                            onFilterChange({
                                ...filters,
                                artists: newValue.map(v => (typeof v === 'string' ? v : v.name))
                            });
                        }}
                        onOpen={fetchTopArtists}
                        onInputChange={(_e, newInputValue, reason) => {
                            if (reason !== 'input') return;
                            if (artistDebounceRef.current) globalThis.clearTimeout(artistDebounceRef.current);
                            artistDebounceRef.current = globalThis.setTimeout(async () => {
                                if (!newInputValue) {
                                    setArtistOptions([]);
                                    return;
                                }
                                setArtistLoading(true);
                                const { data, error } = await supabase
                                    .from('artists')
                                    .select('id, name')
                                    .ilike('name', `%${newInputValue}%`)
                                    .order('name')
                                    .limit(20);
                                if (!error) setArtistOptions((data as { id: string; name: string }[]) || []);
                                setArtistLoading(false);
                            }, 250);
                        }}
                        getOptionLabel={(opt: string | { id: string; name: string }) => (typeof opt === 'string' ? opt : opt.name)}
                        isOptionEqualToValue={(opt, val) =>
                            (typeof opt === 'string' ? opt : opt.name) === (typeof val === 'string' ? val : val.name)
                        }
                        renderInput={(params) => (
                            <TextField
                                {...params}
                                size="small"
                                placeholder={params.InputProps.startAdornment ? undefined : t('filters.search_and_select_artists')}
                                inputProps={{ ...params.inputProps, 'aria-label': t('filters.search_and_select_artists') }}
                            />
                        )}
                    />
                </div>

                {/* Keywords */}
                <div className="hidden sm:block">
                    <Autocomplete
                        multiple
                        freeSolo
                        size="small"
                        limitTags={2}
                        className="filter-field"
                        id="keywords-autocomplete"
                        options={keywordOptions}
                        loading={keywordLoading}
                        value={filters?.keywords?.map((n: string) => ({ id: '', name: n })) || []}
                        onChange={(_e, newValue) => {
                            onFilterChange({
                                ...filters,
                                keywords: newValue.map(v => (typeof v === 'string' ? v : v.name))
                            });
                        }}
                        onOpen={fetchTopKeywords}
                        onInputChange={(_e, newInputValue, reason) => {
                            if (reason !== 'input') return;
                            if (keywordDebounceRef.current) globalThis.clearTimeout(keywordDebounceRef.current);
                            keywordDebounceRef.current = globalThis.setTimeout(async () => {
                                if (!newInputValue) {
                                    setKeywordOptions([]);
                                    return;
                                }
                                setKeywordLoading(true);
                                const { data, error } = await supabase
                                    .from('keywords')
                                    .select('id, name')
                                    .ilike('name', `%${newInputValue}%`)
                                    .order('name')
                                    .limit(20);
                                if (!error) setKeywordOptions((data as { id: string; name: string }[]) || []);
                                setKeywordLoading(false);
                            }, 250);
                        }}
                        getOptionLabel={(opt: string | { id: string; name: string }) => (typeof opt === 'string' ? opt : opt.name)}
                        isOptionEqualToValue={(opt, val) =>
                            (typeof opt === 'string' ? opt : opt.name) === (typeof val === 'string' ? val : val.name)
                        }
                        renderInput={(params) => (
                            <TextField
                                {...params}
                                size="small"
                                placeholder={params.InputProps.startAdornment ? undefined : t('filters.search_and_select_keywords')}
                                inputProps={{ ...params.inputProps, 'aria-label': t('filters.search_and_select_keywords') }}
                            />
                        )}
                    />
                </div>
            </div>
            {/* Clear all, only when something is filtered */}
            {hasFilters && (
                <button
                    type="button"
                    className="h-10 px-2 text-sm text-[var(--color-muted)] hover:text-[var(--color-text)] whitespace-nowrap"
                    onClick={handleClearFilters}
                >
                    {t('filters.clear_filters')}
                </button>
            )}
        </div>
    )
}

export default SongFiltersComponent;
