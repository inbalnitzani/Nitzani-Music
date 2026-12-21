import { useTranslation } from 'react-i18next';

type Props = {
  page: number; // 1-based
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  pageSizeOptions?: number[];
  onPageSizeChange?: (size: number) => void;
};

/** Footer under a data table: "1–10 of 3,858 results" and page controls. */
export default function TableFooter({ page, pageSize, total, onPageChange, pageSizeOptions, onPageSizeChange }: Props) {
  const { t, i18n } = useTranslation();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const fmt = (n: number) => n.toLocaleString(i18n.language);
  const linkButton = 'px-2 py-1 rounded-md text-[var(--color-text)] hover:bg-[var(--color-bg)] disabled:text-[var(--color-muted)] disabled:opacity-60 disabled:hover:bg-transparent disabled:cursor-default';

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm text-[var(--color-muted)]">
      <div className="flex items-center gap-4">
        <span>{t('table.results', { from: fmt(from), to: fmt(to), total: fmt(total) })}</span>
        {pageSizeOptions && onPageSizeChange && (
          <label className="hidden sm:flex items-center gap-2">
            <span>{t('table.rows_per_page')}</span>
            <select
              value={pageSize}
              onChange={e => onPageSizeChange(Number(e.target.value))}
              dir="ltr"
              className="border border-[var(--color-border)] rounded-md bg-white ps-2 pe-7 py-1 text-[var(--color-text)]"
            >
              {pageSizeOptions.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="flex items-center gap-3">
        <span>{t('table.page_of', { page: fmt(page), pages: fmt(pages) })}</span>
        <button type="button" className={linkButton} disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          {t('table.prev')}
        </button>
        <button type="button" className={linkButton} disabled={page >= pages} onClick={() => onPageChange(page + 1)}>
          {t('table.next')}
        </button>
      </div>
    </div>
  );
}
