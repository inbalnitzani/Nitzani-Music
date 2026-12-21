import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../supabaseClient.ts';
import type { SongFinderLog } from '../types/songFinderLog.ts';
import Pagination from './Pagination.tsx';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Translation key for why a search failed; the full message stays in the tooltip. */
function errorLabelKey(log: SongFinderLog): string {
  const message = log.error_message ?? '';
  if (log.http_status === 429) return 'monitoring.sf_rate_limited';
  if (log.http_status === 504) return 'monitoring.sf_timeout';
  if (message.includes('not been indexed')) return 'monitoring.sf_not_indexed';
  if (message.includes('(503)') || message.includes('high demand')) return 'monitoring.sf_ai_busy';
  return 'monitoring.sf_other_error';
}

export default function SongFinderLogs() {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<SongFinderLog[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [weekStats, setWeekStats] = useState<{ total: number; failed: number } | null>(null);

  const fetchLogs = async (page: number, size: number, errorsOnly: boolean) => {
    setIsLoading(true);
    try {
      const from = (page - 1) * size;
      let query = supabase
        .from('song_finder_logs')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, from + size - 1);
      if (errorsOnly) query = query.eq('status', 'error');
      const { data, error, count } = await query;
      if (error) {
        console.error('Error fetching song finder logs:', error);
        return;
      }
      setLogs(data as SongFinderLog[]);
      setTotal(count ?? 0);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchWeekStats = async () => {
    const since = new Date(Date.now() - WEEK_MS).toISOString();
    const [all, failed] = await Promise.all([
      supabase.from('song_finder_logs').select('id', { count: 'exact', head: true }).gte('created_at', since),
      supabase.from('song_finder_logs').select('id', { count: 'exact', head: true }).gte('created_at', since).eq('status', 'error'),
    ]);
    if (all.error || failed.error) return;
    setWeekStats({ total: all.count ?? 0, failed: failed.count ?? 0 });
  };

  useEffect(() => {
    fetchLogs(1, pageSize, onlyErrors);
    fetchWeekStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalPages = Math.ceil(total / pageSize);

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        {weekStats && (
          <p className="text-sm text-gray-600">
            {t('monitoring.sf_last_7_days')}: <span className="font-semibold">{weekStats.total}</span> {t('monitoring.sf_searches')}
            {' · '}
            <span className={weekStats.failed ? 'font-semibold text-red-600' : 'font-semibold'}>{weekStats.failed}</span>{' '}
            {t('monitoring.sf_failed_count')}
          </p>
        )}
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            className="checkbox-base"
            checked={onlyErrors}
            onChange={e => {
              setOnlyErrors(e.target.checked);
              setCurrentPage(1);
              fetchLogs(1, pageSize, e.target.checked);
            }}
          />
          {t('monitoring.sf_only_errors')}
        </label>
      </div>

      {isLoading && (
        <div className="absolute inset-0 bg-white/50 flex items-center justify-center z-10">
          <div className="w-6 h-6 border-2 border-[var(--color-primary)] border-t-transparent rounded-full animate-[spin_0.6s_linear_infinite]"></div>
        </div>
      )}

      <div className="relative overflow-x-auto shadow-md sm:rounded-lg">
        <table className="w-full text-sm text-start text-gray-500">
          <thead className="text-xs text-gray-700 uppercase bg-gray-50">
            <tr>
              <th scope="col" className="px-6 py-3">{t('monitoring.sf_time')}</th>
              <th scope="col" className="hidden sm:table-cell px-6 py-3">{t('monitoring.sf_user')}</th>
              <th scope="col" className="px-6 py-3">{t('monitoring.sf_brief')}</th>
              <th scope="col" className="px-6 py-3">{t('monitoring.sf_result')}</th>
              <th scope="col" className="hidden sm:table-cell px-6 py-3">{t('monitoring.sf_duration')}</th>
            </tr>
          </thead>
          <tbody>
            {!isLoading && logs.length === 0 && (
              <tr className="bg-white">
                <td colSpan={5} className="px-6 py-8 text-center text-gray-400">{t('monitoring.sf_empty')}</td>
              </tr>
            )}
            {logs.map(log => (
              <tr key={log.id} className="bg-white border-b align-top">
                <td className="px-6 py-4 whitespace-nowrap">
                  {new Date(log.created_at).toLocaleString('he-IL', {
                    day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit',
                  })}
                </td>
                <td className="hidden sm:table-cell px-6 py-4 min-w-[11rem] break-all">{log.user_email ?? t('monitoring.sf_visitor')}</td>
                <td className="px-6 py-4 min-w-[14rem] max-w-sm">
                  {log.is_follow_up && (
                    <span className="inline-block me-2 mb-1 px-2 py-0.5 rounded-full bg-gray-100 text-xs text-gray-600">
                      {t('monitoring.sf_follow_up')}
                    </span>
                  )}
                  <span className="text-gray-900 whitespace-pre-wrap">{log.brief}</span>
                </td>
                <td className="px-6 py-4 min-w-[16rem] max-w-md">
                  {log.status === 'success' ? (
                    <>
                      <span className="inline-block mb-1 px-2 py-0.5 rounded-full bg-green-100 text-xs font-medium text-green-800">
                        {t('monitoring.sf_ok')}
                      </span>
                      <ol className="list-decimal ps-5 space-y-0.5">
                        {(log.songs ?? []).map(song => (
                          <li key={song.id} title={song.reason}>
                            {song.link ? (
                              <a href={song.link} target="_blank" rel="noreferrer" className="text-[var(--color-primary)] hover:underline">
                                {song.title}
                              </a>
                            ) : song.title}
                            {song.artist && <span className="text-gray-500"> · {song.artist}</span>}
                          </li>
                        ))}
                      </ol>
                    </>
                  ) : (
                    <span
                      className="inline-block px-2 py-0.5 rounded-full bg-red-100 text-xs font-medium text-red-800"
                      title={log.error_message ?? ''}
                    >
                      {t('monitoring.sf_failed')}: {t(errorLabelKey(log))}
                    </span>
                  )}
                </td>
                <td className="hidden sm:table-cell px-6 py-4 whitespace-nowrap">
                  {log.duration_ms != null ? `${(log.duration_ms / 1000).toFixed(1)}s` : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={total}
        pageSize={pageSize}
        onPageChange={page => {
          if (page < 1 || page > totalPages) return;
          setCurrentPage(page);
          fetchLogs(page, pageSize, onlyErrors);
        }}
        onPageSizeChange={size => {
          setPageSize(size);
          setCurrentPage(1);
          fetchLogs(1, size, onlyErrors);
        }}
      />
    </div>
  );
}
