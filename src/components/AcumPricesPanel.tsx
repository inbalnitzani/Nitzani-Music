import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../supabaseClient.ts';

// Monitoring tab: the daily sync of the calculator's base prices from ACUM's
// published tariff. Shows each run and what it changed, and lets an admin run
// it now or apply a change the sync held back as unusually large.

const ACUM_URL = 'https://apps.acum.org.il/licenses/general/register-payment?action=info&sourceTypeCode=T08';
const PRICE_KEYS = ['level_1', 'level_2', 'level_3', 'level_4', 'extra_minute'] as const;

type Prices = Record<(typeof PRICE_KEYS)[number], number>;
type Row = Prices & { license_type: string; media_type: string; territory: string };
type Change =
    | { kind: 'added'; row: Row }
    | { kind: 'removed'; row: Row }
    | { kind: 'updated'; row: Row; before: Prices };
interface SyncRun {
    id: number;
    ran_at: string;
    status: 'unchanged' | 'updated' | 'held' | 'error';
    trigger: string;
    changes: Change[];
    message: string | null;
}

const STATUS_STYLE: Record<SyncRun['status'], string> = {
    unchanged: 'bg-gray-100 text-gray-700',
    updated: 'bg-green-100 text-green-800',
    held: 'bg-amber-100 text-amber-800',
    error: 'bg-red-100 text-red-800',
};

const fmt = (n: number) => n.toLocaleString('he-IL');

function ChangeLine({ change }: { change: Change }) {
    const { t, i18n } = useTranslation();
    // Point from the old price to the new one in the reading direction
    const arrow = i18n.dir() === 'rtl' ? '←' : '→';
    const { row } = change;
    const label = `${row.license_type} · ${row.media_type} · ${row.territory}`;
    if (change.kind !== 'updated') {
        return (
            <li>
                <span className="font-medium">{t(`acum.change_${change.kind}`)}</span> {label}
                <span className="text-gray-500"> ({PRICE_KEYS.map(k => fmt(row[k])).join(' / ')})</span>
            </li>
        );
    }
    const moved = PRICE_KEYS.filter(k => change.before[k] !== row[k]);
    return (
        <li>
            <span className="font-medium">{label}</span>:{' '}
            {moved.map(k => (
                <span key={k} className="me-3 whitespace-nowrap">
                    {t(`acum.${k}`)} {fmt(change.before[k])} {arrow} <b>{fmt(row[k])}</b>
                </span>
            ))}
        </li>
    );
}

export default function AcumPricesPanel() {
    const { t } = useTranslation();
    const [runs, setRuns] = useState<SyncRun[]>([]);
    const [loading, setLoading] = useState(true);
    const [running, setRunning] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const load = async () => {
        const { data, error } = await supabase
            .from('price_sync_log').select('*')
            .order('ran_at', { ascending: false }).limit(30);
        if (error) setError(error.message);
        else setRuns(data as SyncRun[]);
        setLoading(false);
    };
    useEffect(() => { load(); }, []);

    const run = async (force: boolean) => {
        setRunning(true);
        setError(null);
        const { error } = await supabase.functions.invoke('sync-acum-prices', { body: { force } });
        if (error) setError(error.message);
        await load();
        setRunning(false);
    };

    const latest = runs[0];
    const lastChange = runs.find(r => r.status === 'updated');

    return (
        <div className="space-y-6">
            <div className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6 space-y-3">
                <p className="text-sm text-gray-600">
                    {t('acum.intro')}{' '}
                    <a href={ACUM_URL} target="_blank" rel="noreferrer" className="text-[var(--color-primary)] underline">
                        {t('acum.source')}
                    </a>
                </p>
                <p className="text-sm text-gray-600">{t('acum.fee_note')}</p>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                    <span>
                        {t('acum.last_check')}:{' '}
                        <b>{latest ? new Date(latest.ran_at).toLocaleString('he-IL') : t('acum.never')}</b>
                    </span>
                    {lastChange && (
                        <span>
                            {t('acum.last_change')}: <b>{new Date(lastChange.ran_at).toLocaleDateString('he-IL')}</b>
                        </span>
                    )}
                    <button
                        onClick={() => run(false)}
                        disabled={running}
                        className="ms-auto px-4 py-2 rounded-md bg-[var(--color-primary)] text-white text-sm disabled:opacity-60"
                    >
                        {running ? t('acum.checking') : t('acum.check_now')}
                    </button>
                </div>
                {error && <p className="text-sm text-red-700">{error}</p>}
            </div>

            {latest?.status === 'held' && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 sm:p-6 space-y-3">
                    <p className="font-medium text-amber-900">{t('acum.held_title')}</p>
                    <p className="text-sm text-amber-900">{t('acum.held_body')}</p>
                    <ul className="text-sm space-y-1 list-disc ps-5">
                        {latest.changes.map((c, i) => <ChangeLine key={i} change={c} />)}
                    </ul>
                    <button
                        onClick={() => run(true)}
                        disabled={running}
                        className="px-4 py-2 rounded-md border border-amber-600 text-amber-900 text-sm hover:bg-amber-100 disabled:opacity-60"
                    >
                        {t('acum.apply_anyway')}
                    </button>
                </div>
            )}

            <div>
                <h2 className="text-lg font-semibold mb-3">{t('acum.history')}</h2>
                {loading ? (
                    <p className="text-sm text-gray-500">…</p>
                ) : runs.length === 0 ? (
                    <p className="text-sm text-gray-500">{t('acum.no_runs')}</p>
                ) : (
                    <ul className="space-y-3">
                        {runs.map(r => (
                            <li key={r.id} className="rounded-lg border border-gray-200 bg-white p-3 sm:p-4">
                                <div className="flex flex-wrap items-center gap-3 text-sm">
                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLE[r.status]}`}>
                                        {t(`acum.status_${r.status}`)}
                                    </span>
                                    <span>{new Date(r.ran_at).toLocaleString('he-IL')}</span>
                                    <span className="text-gray-500">{t(`acum.trigger_${r.trigger}`, { defaultValue: r.trigger })}</span>
                                    {r.changes.length > 0 && (
                                        <span className="text-gray-500">{t('acum.n_changes', { count: r.changes.length })}</span>
                                    )}
                                </div>
                                {r.changes.length > 0 && r.status !== 'held' && (
                                    <ul className="mt-2 text-sm space-y-1 list-disc ps-5">
                                        {r.changes.map((c, i) => <ChangeLine key={i} change={c} />)}
                                    </ul>
                                )}
                                {r.message && (
                                    <p className="mt-2 text-xs text-gray-500 whitespace-pre-line" dir="auto">{r.message}</p>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}
