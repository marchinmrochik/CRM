'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { Empty, ErrorNotice } from '../../components/ui';

type Item = {
  id: string;
  applicationId: string;
  title?: string;
  scheduledAt?: string;
  dueAt?: string;
  application: { vacancy: { title: string; company: { name: string } } };
};
export function FocusPanel() {
  const { t, date } = useLocale();
  const query = useQuery({
    queryKey: ['today'],
    queryFn: () => api<{ actions: Item[]; interviews: Item[]; drafts: number }>('today'),
    refetchInterval: 60000,
  });
  return (
    <section className="panel focus-panel">
      <div className="section-title">
        <h2>{t('Your focus today')}</h2>
        {query.data && (
          <span className="muted">
            {t('Draft applications: {count}', { count: query.data.drafts })}
          </span>
        )}
      </div>
      <ErrorNotice error={query.error} />
      {query.isPending && <p role="status">{t('Updating results…')}</p>}
      {query.data && (
        <div className="focus-grid">
          {(
            [
              ['Follow-ups', query.data.actions, 'No follow-ups due in the next 7 days.'],
              ['Upcoming interviews', query.data.interviews, 'No interviews in the next 7 days.'],
            ] as const
          ).map(([heading, items, empty]) => (
            <section key={heading}>
              <h3>{t(heading)}</h3>
              {items.length ? (
                items.map((item) => (
                  <Link
                    className="action-card"
                    key={item.id}
                    href={`/applications/${item.applicationId}`}
                  >
                    <span>
                      <strong>{item.title ?? item.application.vacancy.title}</strong>
                      <small>
                        {item.application.vacancy.company.name} · {item.application.vacancy.title}
                      </small>
                    </span>
                    <span
                      className={
                        new Date(item.dueAt ?? item.scheduledAt!) < new Date() ? 'overdue' : 'muted'
                      }
                    >
                      {date(item.dueAt ?? item.scheduledAt)}
                    </span>
                  </Link>
                ))
              ) : (
                <Empty title={t('Nothing needs attention here')}>{t(empty)}</Empty>
              )}
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
