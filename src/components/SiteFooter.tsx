import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const NOTICE_KEY = 'storageNoticeSeen';

// Footer with the legal links, plus a one-time notice about what the site keeps in
// the browser. The site uses only storage it needs to work (no ad or third-party
// tracking cookies), so this is a notice, not a consent choice.
export default function SiteFooter() {
  const { t } = useTranslation();
  const [noticeOpen, setNoticeOpen] = useState(() => !localStorage.getItem(NOTICE_KEY));

  const dismiss = () => {
    localStorage.setItem(NOTICE_KEY, new Date().toISOString());
    setNoticeOpen(false);
  };

  return (
    <>
      <footer className="mt-12 border-t border-[var(--color-border)] py-6 px-4 text-sm text-[var(--color-muted)]">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          <span>© {new Date().getFullYear()} Yair Nitzani Music</span>
          <Link to="/privacy" className="hover:text-[var(--color-primary)] hover:underline">{t('legal.privacy_title')}</Link>
          <Link to="/accessibility" className="hover:text-[var(--color-primary)] hover:underline">{t('legal.accessibility_title')}</Link>
        </div>
      </footer>

      {noticeOpen && (
        <div
          role="region"
          aria-label={t('legal.notice_label')}
          className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:end-4 sm:max-w-md z-50 bg-white border border-[var(--color-border)] shadow-lg rounded-xl p-4 text-sm text-gray-700"
        >
          <p className="leading-relaxed">
            {t('legal.notice_text')}{' '}
            <Link to="/privacy" className="underline hover:text-[var(--color-primary)]">{t('legal.privacy_link')}</Link>
          </p>
          <div className="mt-3 flex justify-end">
            <button type="button" className="btn btn-primary text-sm" onClick={dismiss}>
              {t('legal.notice_ok')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
