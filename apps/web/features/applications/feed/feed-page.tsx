'use client';
import { useState } from 'react';
import Link from 'next/link';
import { RefreshCw } from 'lucide-react';
import { api } from '../../../lib/api';
import { useAction } from '../../../components/actions';
import { useLocale } from '../../../components/locale';
import { PageHeader } from '../../../components/page-header';
import { Empty, ErrorNotice } from '../../../components/ui';
import { useCatalog } from '../../preparation/queries';
import { applicationHref } from '../links';
import { hiddenReasons, isChecking, passReasons, useFeed, useFeedRules, type Feed } from './feed';
import { FeedCard, type Taken } from './feed-card';
import { FeedRulesForm } from './feed-rules';
import '../applications.css';

export function FeedPage() {
  const { t, locale } = useLocale();
  const rules = useFeedRules();
  const feed = useFeed();
  const catalog = useCatalog();
  const { error, run } = useAction();
  const [taken, setTaken] = useState<Taken | null>(null);
  const enabled = !!rules.data?.value.enabled;
  const checking = isChecking(feed.data?.check?.status);
  const name = (id: string) =>
    catalog.data?.technologies.find((technology) => technology.id === id)?.names[locale] ?? '';
  const items = feed.data?.items ?? [];
  return (
    <>
      <PageHeader
        title={t('New vacancies')}
        subtitle={t('One feed, sifted by your rules. Take what you would really apply to.')}
      >
        {enabled && (
          <button
            type="button"
            className="button"
            disabled={checking}
            onClick={() => void run(() => api('feed/check', {}))}
          >
            <RefreshCw size={15} aria-hidden="true" />
            {t('Check now')}
          </button>
        )}
      </PageHeader>
      <ErrorNotice error={rules.error ?? feed.error ?? error} />
      <div role="status">
        {checking && <p className="info-banner">{t('Looking for new vacancies…')}</p>}
        {taken && (
          <p className="info-banner">
            {taken.id ? (
              <>
                {t('Saved: {title}.', { title: taken.title })}{' '}
                <Link href={applicationHref(taken.id)}>
                  {t('Open and prepare the application')}
                </Link>
              </>
            ) : (
              t('This vacancy is already among your applications: {title}.', { title: taken.title })
            )}
          </p>
        )}
      </div>
      {feed.data?.check && !checking && <LastCheck check={feed.data.check} />}
      {rules.data && (
        <details className="panel feed-rules" open={!enabled}>
          <summary>{t('What to look for')}</summary>
          <FeedRulesForm rules={rules.data} />
        </details>
      )}
      {enabled &&
        (items.length
          ? items.map((item) => (
              <FeedCard
                key={item.id}
                item={item}
                topics={item.topics.map(name).filter(Boolean)}
                onTaken={setTaken}
              />
            ))
          : feed.data &&
            !checking && (
              <Empty title={t('Nothing new')}>
                {t('The next check is by itself. Meanwhile add what you found with the bookmark.')}
              </Empty>
            ))}
      {feed.data && <FeedSummary feed={feed.data} enabled={enabled} />}
    </>
  );
}
function LastCheck({ check }: { check: NonNullable<Feed['check']> }) {
  const { t, date } = useLocale();
  const { result } = check;
  const hidden = Object.entries(hiddenReasons).flatMap(([reason, text]) => {
    const count = result?.hidden[reason];
    return count ? [t(text, { count })] : [];
  });
  return (
    <>
      <ErrorNotice error={check.error ? new Error(check.error) : null} />
      {result && (
        <p className="muted">
          {t('Checked {date}: read {read}, new {added}, known already {known}.', {
            date: date(check.at),
            read: result.read,
            added: result.added,
            known: result.known,
          })}{' '}
          {!!hidden.length && `${t('Hidden by your rules:')} ${hidden.join(', ')}. `}
          {!!result.postponed &&
            t('{count} more wait for tomorrow: at most 20 a day.', { count: result.postponed })}
        </p>
      )}
    </>
  );
}
function FeedSummary({ feed: { summary, passed }, enabled }: { feed: Feed; enabled: boolean }) {
  const { t } = useLocale();
  const { error, run } = useAction();
  if (!summary.shown && !passed.length) return null;
  return (
    <section className="panel">
      <h2>{t('Two weeks of the feed')}</h2>
      <p>
        {t('Shown {shown}, taken {taken}.', { shown: summary.shown, taken: summary.taken })}{' '}
        {!!summary.passed.length &&
          `${t('Passed by:')} ${summary.passed
            .map(({ reason, count }) => `${t(passReasons[reason] ?? reason)} ${count}`)
            .join(', ')}.`}
      </p>
      {enabled && summary.worthless && (
        <p className="info-banner">
          {t(
            'You took fewer than three vacancies in two weeks. Change the rules by the most frequent reason, or turn the feed off: it takes more time than it gives.',
          )}
        </p>
      )}
      <ErrorNotice error={error} />
      {!!passed.length && (
        <details>
          <summary>{t('Passed by lately')}</summary>
          <ul className="feed-passed">
            {passed.map((item) => (
              <li key={item.id}>
                <span>
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    {item.title} · {item.company}
                  </a>{' '}
                  <small className="muted">{t(passReasons[item.reason ?? 'other'])}</small>
                </span>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => void run(() => api(`feed/${item.id}/return`, {}))}
                >
                  {t('Return')}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
