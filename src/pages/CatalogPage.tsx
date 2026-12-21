import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpDown, GitMerge, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { supabase } from '../supabaseClient.ts';
import Modal from '../components/Modal.tsx';
import TableFooter from '../components/TableFooter.tsx';
import SongIndexer from '../components/SongIndexer.tsx';

type Kind = 'artists' | 'authors' | 'keywords' | 'genres';
type Tab = Kind | 'index';
type Row = { id: number; name: string; song_count: number; total_count: number; sample_songs: { id: number; title: string }[]; is_represented: boolean };

const TABS: Tab[] = ['artists', 'authors', 'keywords', 'genres', 'index'];
const LINK: Record<Kind, { table: string; column: string; filterParam?: string }> = {
  artists: { table: 'song_artists', column: 'artist_id', filterParam: 'artists' },
  authors: { table: 'song_authors', column: 'author_id', filterParam: 'authors' },
  keywords: { table: 'song_keywords', column: 'keyword_id', filterParam: 'keywords' },
  genres: { table: 'song_genres', column: 'genre_id' },
};
const PAGE_SIZE = 50;
// Changing a name clears the Song Finder index of its songs. Re-index small changes right
// away; bigger ones are left to the Search index tab, so one click can't use up the AI quota.
const AUTO_REINDEX_LIMIT = 100;
const EMBED_BATCH = 50;

async function songIdsFor(kind: Kind, tagId: number): Promise<number[]> {
  const { table, column } = LINK[kind];
  const ids: number[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select('song_id').eq(column, tagId).range(from, from + 999);
    if (error || !data) break;
    ids.push(...data.map(r => r.song_id as number));
    if (data.length < 1000) break;
  }
  return ids;
}

async function reindex(songIds: number[]) {
  for (let i = 0; i < songIds.length; i += EMBED_BATCH) {
    const { error } = await supabase.functions.invoke('embed-songs', { body: { song_ids: songIds.slice(i, i + EMBED_BATCH) } });
    if (error) {
      console.error('Re-indexing songs failed:', error);
      return;
    }
  }
}

export default function CatalogPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.includes(params.get('tab') as Tab) ? params.get('tab') : 'artists') as Tab;
  const kind = tab === 'index' ? null : tab;

  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'name' | 'songs'>('name');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [mergeSource, setMergeSource] = useState<Row | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);

  const load = useCallback(async () => {
    if (!kind) return;
    setLoading(true);
    const { data, error } = await supabase.rpc('catalog_tags', {
      kind, search: search.trim(), sort, page_offset: (page - 1) * PAGE_SIZE, page_size: PAGE_SIZE,
    });
    setLoading(false);
    if (error) {
      console.error('Loading catalog failed:', error);
      setError(t('catalog.load_error'));
      return;
    }
    const list = (data ?? []) as Row[];
    setRows(list);
    setTotal(list[0]?.total_count ?? 0);
  }, [kind, search, sort, page, t]);

  // Debounce typing in the search box
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(load, 200);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [load]);

  const switchTab = (next: Tab) => {
    setParams({ tab: next });
    setSearch('');
    setPage(1);
    setEditingId(null);
    setAdding(false);
    setNotice(null);
    setError(null);
  };

  /** After a change: tell the admin, refresh the list, re-index affected songs if few. */
  const afterChange = async (message: string, songIds: number[]) => {
    setError(null);
    if (songIds.length > AUTO_REINDEX_LIMIT) {
      setNotice(`${message} ${t('catalog.reindex_later', { count: songIds.length })}`);
    } else {
      setNotice(message);
      if (songIds.length) reindex(songIds);
    }
    await load();
  };

  const findByName = async (name: string, exceptId?: number) => {
    const { data } = await supabase.from(kind!).select('id, name').ilike('name', name.replace(/[%_]/g, '\\$&'));
    return (data ?? []).find(r => r.id !== exceptId && r.name.trim() === name.trim());
  };

  const saveRename = async (row: Row) => {
    const name = editName.trim();
    if (!name || name === row.name) { setEditingId(null); return; }
    if (await findByName(name, row.id)) {
      setError(t('catalog.name_exists', { name }));
      return;
    }
    const { error } = await supabase.from(kind!).update({ name }).eq('id', row.id);
    if (error) { setError(t('catalog.save_error')); return; }
    setEditingId(null);
    await afterChange(t('catalog.renamed', { from: row.name, to: name }), await songIdsFor(kind!, row.id));
  };

  const saveNew = async () => {
    const name = newName.trim();
    if (!name) return;
    if (await findByName(name)) { setError(t('catalog.name_exists', { name })); return; }
    const { error } = await supabase.from(kind!).insert({ name });
    if (error) { setError(t('catalog.save_error')); return; }
    setAdding(false);
    setNewName('');
    await afterChange(t('catalog.added', { name }), []);
  };

  const iconButton = 'p-1.5 rounded-md text-[var(--color-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-bg)]';
  const filterParam = kind ? LINK[kind].filterParam : undefined;

  return (
    <div className="p-4 sm:p-8">
      {/* native-flex: lay out rows with plain dir="rtl", not the global reversed-flex rule */}
      <div className="native-flex bg-white border border-[var(--color-border)] rounded-2xl shadow-[0_1px_2px_rgb(23_20_18/0.04)]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[var(--color-border)]">
          <h1 className="text-lg font-semibold text-[var(--color-text)]">{t('catalog.title')}</h1>
          {kind && (
            <button type="button" className="btn btn-primary !px-3.5 !py-2 text-sm" onClick={() => { setAdding(true); setNewName(''); }}>
              <Plus size={16} aria-hidden /> {t(`catalog.add_${kind}`)}
            </button>
          )}
        </div>

        {/* Tabs */}
        <div role="tablist" className="flex gap-1 overflow-x-auto px-5 pt-3 border-b border-[var(--color-border)]">
          {TABS.map(key => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => switchTab(key)}
              className={`whitespace-nowrap px-3 pb-2.5 text-sm border-b-2 -mb-px transition-colors ${
                tab === key
                  ? 'border-[var(--color-primary)] text-[var(--color-text)] font-medium'
                  : 'border-transparent text-[var(--color-muted)] hover:text-[var(--color-text)]'
              }`}
            >
              {t(`catalog.tab_${key}`)}
            </button>
          ))}
        </div>

        {tab === 'index' ? (
          <div className="p-5">
            <p className="text-sm text-[var(--color-muted)] mb-4">{t('catalog.index_help')}</p>
            <SongIndexer />
          </div>
        ) : (
          <>
            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-[var(--color-border)]">
              <label className="relative flex-1 min-w-[200px] max-w-sm">
                <span className="sr-only">{t('catalog.search')}</span>
                <Search size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-[var(--color-muted)]" aria-hidden />
                <input
                  type="search"
                  value={search}
                  onChange={e => { setSearch(e.target.value); setPage(1); }}
                  placeholder={t('catalog.search')}
                  className="w-full h-9 ps-9 pe-3 text-sm border border-[var(--color-border)] rounded-lg bg-white focus:outline-none focus:border-[var(--color-primary)]"
                />
              </label>
              <button
                type="button"
                onClick={() => { setSort(s => (s === 'name' ? 'songs' : 'name')); setPage(1); }}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-sm border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-bg)]"
              >
                <ArrowUpDown size={15} aria-hidden />
                {sort === 'name' ? t('catalog.sort_name') : t('catalog.sort_songs')}
              </button>
            </div>

            {(notice || error) && (
              <div
                role={error ? 'alert' : 'status'}
                className={`mx-5 mt-3 flex items-start justify-between gap-3 rounded-lg px-3 py-2 text-sm ${
                  error ? 'bg-[var(--color-danger-bg)] text-[var(--color-danger)]' : 'bg-green-50 text-green-800'
                }`}
              >
                <span>{error ?? notice}</span>
                <button type="button" aria-label={t('catalog.dismiss')} onClick={() => { setError(null); setNotice(null); }}>
                  <X size={16} aria-hidden />
                </button>
              </div>
            )}

            {/* Table */}
            <div className="relative overflow-x-auto">
              <table className="min-w-full text-sm text-start">
                <thead className="text-xs text-[var(--color-muted)] border-b border-[var(--color-border)]">
                  <tr>
                    <th scope="col" className="px-5 py-3 text-start font-medium w-[30%]">{t('catalog.col_name')}</th>
                    <th scope="col" className="px-5 py-3 text-start font-medium">{t('catalog.col_songs')}</th>
                    <th scope="col" className="px-5 py-3 w-36"><span className="sr-only">{t('catalog.col_actions')}</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {adding && (
                    <tr className="bg-[var(--color-bg)]">
                      <td className="px-5 py-2" colSpan={3}>
                        <form className="flex flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); saveNew(); }}>
                          <input
                            autoFocus
                            value={newName}
                            onChange={e => setNewName(e.target.value)}
                            placeholder={t(`catalog.new_${kind}`)}
                            className="h-8 px-2.5 text-sm border border-[var(--color-border)] rounded-md bg-white min-w-[240px]"
                          />
                          <button type="submit" className="btn btn-primary !px-3 !py-1.5 text-sm">{t('catalog.save')}</button>
                          <button type="button" className="btn btn-secondary !px-3 !py-1.5 text-sm" onClick={() => setAdding(false)}>{t('catalog.cancel')}</button>
                        </form>
                      </td>
                    </tr>
                  )}
                  {rows.map(row => (
                    <tr key={row.id} className="hover:bg-[var(--color-bg)]/60">
                      <td className="px-5 py-2.5 text-[var(--color-text)]">
                        {editingId === row.id ? (
                          <form className="flex flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); saveRename(row); }}>
                            <input
                              autoFocus
                              value={editName}
                              onChange={e => setEditName(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Escape') setEditingId(null); }}
                              className="h-8 px-2.5 text-sm border border-[var(--color-border)] rounded-md bg-white min-w-[240px]"
                            />
                            <button type="submit" className="btn btn-primary !px-3 !py-1.5 text-sm">{t('catalog.save')}</button>
                            <button type="button" className="btn btn-secondary !px-3 !py-1.5 text-sm" onClick={() => setEditingId(null)}>{t('catalog.cancel')}</button>
                          </form>
                        ) : (
                          <span className="inline-flex items-center gap-2">
                            {row.name}
                            {row.is_represented && (
                              <span className="rounded-md bg-[var(--color-primary-light)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-primary-dark)]">
                                {t('catalog.represented')}
                              </span>
                            )}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-2.5">
                        {row.song_count === 0 ? (
                          <span className="text-xs text-[var(--color-muted)]">{t('catalog.no_songs')}</span>
                        ) : (
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
                            {row.sample_songs.map((song, i) => (
                              <span key={song.id} className="inline-flex items-center gap-1.5">
                                {i > 0 && <span className="text-[var(--color-border)]" aria-hidden>·</span>}
                                <Link
                                  to={`/songs?${new URLSearchParams({ searchText: song.title })}`}
                                  className="text-[var(--color-text-soft)] hover:text-[var(--color-primary)] hover:underline"
                                >
                                  {song.title}
                                </Link>
                              </span>
                            ))}
                            {row.song_count > row.sample_songs.length && (
                              filterParam ? (
                                <Link
                                  to={`/songs?${new URLSearchParams({ [filterParam]: row.name })}`}
                                  className="ms-1 inline-flex rounded-md border border-[var(--color-border)] px-1.5 py-0.5 text-xs text-[var(--color-muted)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary)]"
                                >
                                  {t('catalog.and_more', { count: row.song_count - row.sample_songs.length })}
                                </Link>
                              ) : (
                                <span className="ms-1 text-xs text-[var(--color-muted)]">
                                  {t('catalog.and_more', { count: row.song_count - row.sample_songs.length })}
                                </span>
                              )
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="flex justify-end gap-1">
                          <button type="button" className={iconButton} aria-label={t('catalog.rename')} title={t('catalog.rename')}
                            onClick={() => { setEditingId(row.id); setEditName(row.name); }}>
                            <Pencil size={16} aria-hidden />
                          </button>
                          <button type="button" className={iconButton} aria-label={t('catalog.merge')} title={t('catalog.merge')}
                            onClick={() => setMergeSource(row)}>
                            <GitMerge size={16} aria-hidden />
                          </button>
                          <button type="button" className={`${iconButton} hover:!text-[var(--color-danger)]`} aria-label={t('catalog.delete')} title={t('catalog.delete')}
                            onClick={() => setDeleteTarget(row)}>
                            <Trash2 size={16} aria-hidden />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!loading && rows.length === 0 && (
                    <tr><td colSpan={3} className="px-5 py-10 text-center text-[var(--color-muted)]">{t('catalog.empty')}</td></tr>
                  )}
                </tbody>
              </table>
              {loading && (
                <div className="absolute inset-0 bg-white/50 flex items-center justify-center">
                  <div className="w-5 h-5 border-2 border-[var(--color-primary)] border-t-transparent rounded-full animate-[spin_0.6s_linear_infinite]" />
                </div>
              )}
            </div>
            <div className="border-t border-[var(--color-border)]">
              <TableFooter page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
            </div>
          </>
        )}
      </div>

      {kind && mergeSource && (
        <MergeDialog
          kind={kind}
          source={mergeSource}
          onClose={() => setMergeSource(null)}
          onMerged={async (target, songIds) => {
            setMergeSource(null);
            await afterChange(t('catalog.merged', { from: mergeSource.name, to: target.name }), songIds);
          }}
        />
      )}
      {kind && deleteTarget && (
        <DeleteDialog
          kind={kind}
          target={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDeleted={async songIds => {
            setDeleteTarget(null);
            await afterChange(t('catalog.deleted', { name: deleteTarget.name }), songIds);
          }}
        />
      )}
    </div>
  );
}

function MergeDialog({ kind, source, onClose, onMerged }: {
  kind: Kind; source: Row; onClose: () => void; onMerged: (target: Row, songIds: number[]) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState(source.name.split(/\s+/)[0] ?? '');
  const [options, setOptions] = useState<Row[]>([]);
  const [target, setTarget] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      const { data } = await supabase.rpc('catalog_tags', { kind, search: query.trim(), sort: 'songs', page_offset: 0, page_size: 10 });
      setOptions(((data ?? []) as Row[]).filter(r => r.id !== source.id));
    }, 200);
    return () => clearTimeout(timer);
  }, [kind, query, source.id]);

  const merge = async () => {
    if (!target) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('merge_catalog_tags', { kind, source_id: source.id, target_id: target.id });
    setBusy(false);
    if (error) { console.error('Merge failed:', error); setError(t('catalog.save_error')); return; }
    onMerged(target, (data ?? []) as number[]);
  };

  return (
    <Modal isOpen onClose={onClose} title={t('catalog.merge_title', { name: source.name })}>
      <div className="w-full sm:w-[24rem] space-y-4 text-sm">
        <p className="text-[var(--color-text-soft)]">{t('catalog.merge_help', { name: source.name, count: source.song_count })}</p>
        <label className="relative block">
          <span className="sr-only">{t('catalog.search')}</span>
          <Search size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-[var(--color-muted)]" aria-hidden />
          <input
            autoFocus
            type="search"
            value={query}
            onChange={e => { setQuery(e.target.value); setTarget(null); }}
            placeholder={t('catalog.merge_search')}
            className="w-full h-9 ps-9 pe-3 border border-[var(--color-border)] rounded-lg"
          />
        </label>
        <ul className="max-h-64 overflow-y-auto divide-y divide-[var(--color-border)] border border-[var(--color-border)] rounded-lg" role="listbox">
          {options.map(option => (
            <li key={option.id} role="option" aria-selected={target?.id === option.id}>
              <button
                type="button"
                onClick={() => setTarget(option)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-start hover:bg-[var(--color-bg)] ${
                  target?.id === option.id ? 'bg-[var(--color-primary-light)]' : ''
                }`}
              >
                <span>{option.name}</span>
                <span className="text-xs text-[var(--color-muted)]">{t('catalog.songs_count', { count: option.song_count })}</span>
              </button>
            </li>
          ))}
          {options.length === 0 && <li className="px-3 py-4 text-center text-[var(--color-muted)]">{t('catalog.empty')}</li>}
        </ul>
        {target && (
          <p className="rounded-lg bg-[var(--color-bg)] px-3 py-2">
            {t('catalog.merge_confirm', { from: source.name, to: target.name })}
          </p>
        )}
        {error && <p role="alert" className="text-[var(--color-danger)]">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary text-sm" onClick={onClose}>{t('catalog.cancel')}</button>
          <button type="button" className="btn btn-primary text-sm" disabled={!target || busy} onClick={merge}>
            {busy ? t('catalog.working') : t('catalog.merge')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function DeleteDialog({ kind, target, onClose, onDeleted }: {
  kind: Kind; target: Row; onClose: () => void; onDeleted: (songIds: number[]) => void;
}) {
  const { t } = useTranslation();
  const [titles, setTitles] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const ids = await songIdsFor(kind, target.id);
      if (!ids.length) { setTitles([]); return; }
      const { data } = await supabase.from('songs').select('title').in('id', ids.slice(0, 20)).order('title');
      setTitles((data ?? []).map(s => s.title as string));
    })();
  }, [kind, target.id]);

  const remove = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('delete_catalog_tag', { kind, tag_id: target.id });
    setBusy(false);
    if (error) { console.error('Delete failed:', error); setError(t('catalog.save_error')); return; }
    onDeleted((data ?? []) as number[]);
  };

  return (
    <Modal isOpen onClose={onClose} title={t('catalog.delete_title', { name: target.name })}>
      <div className="w-full sm:w-[24rem] space-y-4 text-sm">
        {target.song_count === 0 ? (
          <p>{t('catalog.delete_unused')}</p>
        ) : (
          <>
            <p className="text-[var(--color-text-soft)]">{t('catalog.delete_used', { count: target.song_count })}</p>
            {titles && (
              <ul className="max-h-48 overflow-y-auto list-disc ps-5 text-[var(--color-text-soft)]">
                {titles.map((title, i) => <li key={i}>{title}</li>)}
                {target.song_count > titles.length && <li className="list-none text-[var(--color-muted)]">{t('catalog.and_more', { count: target.song_count - titles.length })}</li>}
              </ul>
            )}
          </>
        )}
        {error && <p role="alert" className="text-[var(--color-danger)]">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary text-sm" onClick={onClose}>{t('catalog.cancel')}</button>
          <button type="button" className="btn btn-danger text-sm" disabled={busy} onClick={remove}>
            {busy ? t('catalog.working') : t('catalog.delete')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
