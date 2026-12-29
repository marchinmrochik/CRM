'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAction } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';

type Reminder = {
  id: string;
  revision: number;
  title: string;
  company: string;
  items: { kind: 'follow_up' | 'silence'; eventId: string; dueDate: string; daysLeft: number }[];
};
export function Reminders({ id }: { id?: string }) {
  const { t, locale } = useLocale();
  const { error, run } = useAction();
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const query = useQuery({
    queryKey: ['reminders', zone, id],
    queryFn: () =>
      api<Reminder[]>('reminders?' + new URLSearchParams({ zone, ...(id ? { id } : {}) })),
    refetchInterval: 60000,
  });
  if (!query.data?.length && !query.error && !error) return null;
  const date = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', dateStyle: 'medium' });
  return (
    <section className="panel">
      <h2>{t('Application reminders')}</h2>
      <ErrorNotice error={error ?? query.error} />
      {query.data?.map((row) => (
        <div key={row.id}>
          {!id && (
            <Link href={'/applications/' + row.id}>
              {row.company} · {row.title}
            </Link>
          )}
          {row.items.map(({ eventId, kind, dueDate, daysLeft }) => (
            <div key={kind}>
              <p>
                <strong>
                  {t(kind === 'follow_up' ? 'Follow up with recruiter' : 'Check for a response')}
                </strong>
                {' · '}
                <time className={daysLeft < 0 ? 'overdue' : ''} dateTime={dueDate}>
                  {date.format(new Date(dueDate + 'T00:00:00Z'))}
                </time>
              </p>
              {daysLeft <= 0 && (
                <div className="button-row">
                  {kind === 'silence' && (
                    <button
                      type="button"
                      className="button"
                      onClick={() => {
                        if (confirm(t('Mark this application as having no response?')))
                          void run(() =>
                            api('applications/' + row.id + '/transition', {
                              revision: row.revision,
                              status: 'no_response',
                            }),
                          );
                      }}
                    >
                      {t('Mark as no response')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="text-button"
                    onClick={() =>
                      void run(() =>
                        api('reminders/' + row.id + '/dismiss', {
                          kind,
                          eventId,
                          zone,
                          revision: row.revision,
                        }),
                      )
                    }
                  >
                    {t(kind === 'follow_up' ? 'Dismiss follow-up' : 'Dismiss suggestion')}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
