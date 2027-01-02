'use client';
import { useEffect, useRef, useState } from 'react';
import { BookmarkPlus } from 'lucide-react';
import { captureBookmark } from '../../lib/capture';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import './settings.css';

export function BrowserPage() {
  const { t } = useLocale();
  const link = useRef<HTMLAnchorElement>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    // React refuses such an address in a property. Here it is only dragged, never opened.
    link.current?.setAttribute('href', captureBookmark(location.origin));
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(captureBookmark(location.origin));
      setNotice('The address of the bookmark is copied.');
    } catch {
      setNotice('Drag the button instead: the browser did not allow copying.');
    }
  };
  return (
    <>
      <PageHeader
        title={t('Browser button')}
        subtitle={t('Save a vacancy from its own page with one click.')}
      />
      <section className="panel settings-panel">
        <h2>{t('Set it up once')}</h2>
        <ol>
          <li>{t('Show the bookmarks bar: press Ctrl+Shift+B.')}</li>
          <li>{t('Drag this button to the bookmarks bar:')}</li>
        </ol>
        <p>
          <a
            ref={link}
            className="button primary"
            draggable
            onClick={(event) => {
              event.preventDefault();
              setNotice('Drag the button to the bookmarks bar, a click here does nothing.');
            }}
          >
            <BookmarkPlus size={17} aria-hidden="true" />
            {t('Save vacancy')}
          </a>
        </p>
        <p className="muted">
          {t('If dragging does not work, add any page to bookmarks and replace its address:')}{' '}
          <button type="button" className="text-button" onClick={() => void copy()}>
            {t('Copy the address')}
          </button>
        </p>
        {notice && <p role="status">{t(notice)}</p>}
      </section>
      <section className="panel settings-panel">
        <h2>{t('How to use it')}</h2>
        <p>
          {t(
            'Open a vacancy on its site and press the bookmark. The app opens in a new tab with the link and the text filled in: check them and save.',
          )}
        </p>
        <p>
          {t(
            'On LinkedIn and Indeed select the text of the vacancy first: these sites forbid programs to copy their pages, so only your selection is taken.',
          )}
        </p>
        <p className="muted">
          {t(
            'The button works only when you press it and reads only the open page. Nothing is sent to other computers. If a site blocks it, paste the link and the text by hand as before.',
          )}
        </p>
      </section>
    </>
  );
}
