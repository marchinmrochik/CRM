'use client';
import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { api } from '../../../lib/api';
import { useRefresh } from '../../../components/actions';
import { useLocale } from '../../../components/locale';
import { ErrorNotice } from '../../../components/ui';
import { passReasons, type FeedItem } from './feed';

export interface Taken {
  title: string;
  /** Null when this vacancy had been saved before. */
  id: string | null;
}
export function FeedCard({
  item,
  topics,
  onTaken,
}: {
  item: FeedItem;
  topics: string[];
  onTaken: (taken: Taken) => void;
}) {
  const { t, date } = useLocale();
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const decide = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Action failed.')));
    }
    setBusy(false);
  };
  return (
    <article className="panel feed-card">
      <h2>{item.title}</h2>
      <p>
        {[item.company, item.location, item.salary].filter(Boolean).join(' · ')}
        {item.publishedAt && <span className="muted"> · {date(item.publishedAt)}</span>}
      </p>
      {!!topics.length && (
        <p className="muted">{t('Named in the text: {names}', { names: topics.join(', ') })}</p>
      )}
      <details>
        <summary>{t('Text of the vacancy')}</summary>
        <p className="description">{item.text}</p>
      </details>
      <ErrorNotice error={error} />
      <div className="button-row">
        <button
          type="button"
          className="button primary"
          disabled={busy}
          onClick={() =>
            void decide(async () => {
              const { id } = await api<{ id: string | null }>(`feed/${item.id}/take`, {});
              onTaken({ id, title: item.title });
            })
          }
        >
          {t('Take it')}
        </button>
        <a className="button" href={item.url} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={15} aria-hidden="true" />
          {t('Open on DOU')}
        </a>
        <details className="feed-pass">
          <summary className="button">{t('Pass')}</summary>
          <div className="button-row" role="group" aria-label={t('Why it does not suit')}>
            {Object.entries(passReasons).map(([reason, name]) => (
              <button
                key={reason}
                type="button"
                className="button"
                disabled={busy}
                onClick={() =>
                  void decide(async () => {
                    await api(`feed/${item.id}/pass`, { reason });
                  })
                }
              >
                {t(name)}
              </button>
            ))}
          </div>
        </details>
      </div>
    </article>
  );
}
