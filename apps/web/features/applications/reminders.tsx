'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAction } from '../../components/actions';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';

export type Reminder = {
  id: string;
  revision: number;
  title: string;
  company: string;
  items: { kind: 'follow_up' | 'silence'; eventId: string; dueDate: string; daysLeft: number }[];
};
export function useReminders(id?: string) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return useQuery({
    queryKey: ['reminders', zone, id],
    queryFn: () =>
      api<Reminder[]>(
        'reminders?' + new URLSearchParams({ zone, ...(id ? { id } : { pending: '1' }) }),
      ),
    refetchInterval: 60000,
  });
}
export function Reminders({ id }: { id: string }) {
  const { t } = useLocale();
  const query = useReminders(id);
  if (!query.data?.length && !query.error) return null;
  return (
    <section className="panel">
      <h2>{t('Application reminders')}</h2>
      <ErrorNotice error={query.error} />
      {query.data?.map((row) => (
        <ReminderActions key={row.id} row={row} />
      ))}
    </section>
  );
}
export function ReminderActions({ row }: { row: Reminder }) {
  const { t, locale } = useLocale();
  const { error, run } = useAction();
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const date = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', dateStyle: 'medium' });
  return (
    <>
      <ErrorNotice error={error} />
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
                  onClick={async () => {
                    const text = t('Mark this application as having no response?');
                    if (await ask({ text, action: t('Mark as no response') }))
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
    </>
  );
}
