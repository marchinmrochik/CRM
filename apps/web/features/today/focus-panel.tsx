'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { useAction } from '../../components/actions';
import { Empty, ErrorNotice } from '../../components/ui';
import { ReminderActions, type Reminder } from '../applications/reminders';
import { ReplyDialog } from './reply-dialog';

type Item = {
  id: string;
  applicationId: string;
  title?: string;
  type?: string;
  outcome?: string | null;
  scheduledAt?: string;
  dueAt?: string;
  application: { revision: number; vacancy: { title: string; company: { name: string } } };
};
type Schedule = { actions: Item[]; interviews: Item[]; drafts: number };
type Group = { id: string; title: string; company: string; items: Item[]; pending?: Reminder };
function groups(data: Schedule, pending: Reminder[]) {
  const byId = new Map<string, Group>();
  for (const item of [...data.actions, ...data.interviews]) {
    const vacancy = item.application.vacancy;
    const group = byId.get(item.applicationId) ?? {
      id: item.applicationId,
      title: vacancy.title,
      company: vacancy.company.name,
      items: [] as Item[],
    };
    group.items.push(item);
    byId.set(group.id, group);
  }
  for (const row of pending) {
    const group = byId.get(row.id) ?? {
      id: row.id,
      title: row.title,
      company: row.company,
      items: [],
    };
    byId.set(row.id, { ...group, pending: row });
  }
  return [...byId.values()];
}
const sections = [
  'Overdue',
  'Due today',
  'Upcoming interviews',
  'Waiting for a response',
  'Next seven days',
];
function priority(group: Group, now: Date) {
  const actions = group.items.filter((item) => item.dueAt);
  const reminders = group.pending?.items ?? [];
  if (
    group.items.some((item) => new Date((item.dueAt ?? item.scheduledAt)!) < now) ||
    reminders.some((item) => item.daysLeft < 0)
  )
    return 0;
  if (
    actions.some((item) => new Date(item.dueAt!).toDateString() === now.toDateString()) ||
    reminders.length
  )
    return 1;
  if (group.items.some((item) => item.scheduledAt)) return 2;
  return group.pending ? 3 : 4;
}
function FocusItem({ item, now }: { item: Item; now: Date }) {
  const { t, date, label } = useLocale();
  const { error, run } = useAction();
  const path = 'applications/' + item.applicationId;
  const revision = item.application.revision;
  return (
    <div className="focus-item">
      <div>
        <strong>
          {item.title ?? t('{type} interview', { type: label(item.type ?? 'other') })}
        </strong>
        <small className={new Date((item.dueAt ?? item.scheduledAt)!) < now ? 'overdue' : 'muted'}>
          {date(item.dueAt ?? item.scheduledAt)}
        </small>
      </div>
      {item.dueAt ? (
        <button
          className="button"
          onClick={() =>
            void run(() => api(path + '/actions/' + item.id + '/complete', { revision }))
          }
        >
          {t('Complete')}
        </button>
      ) : (
        <div className="button-row">
          <Link href={`/${path}/${new Date(item.scheduledAt!) < now ? 'debrief' : 'prepare'}`}>
            {t(new Date(item.scheduledAt!) < now ? 'After the interview' : 'Before the interview')}
          </Link>
          {(['completed', 'cancelled'] as const).map((status) => (
            <button
              key={status}
              className="button"
              onClick={async () => {
                const done = status === 'completed';
                const text = t(
                  done ? 'Mark this interview as completed?' : 'Mark this interview as cancelled?',
                );
                if (await ask({ text, action: t(done ? 'It took place' : 'It was cancelled') }))
                  void run(() =>
                    api(
                      path + '/interviews/' + item.id,
                      { revision, status, outcome: item.outcome ?? '' },
                      'PATCH',
                    ),
                  );
              }}
            >
              {t(status === 'completed' ? 'Completed' : 'Cancelled')}
            </button>
          ))}
        </div>
      )}
      <ErrorNotice error={error} />
    </div>
  );
}
function FocusCard({ group, now }: { group: Group; now: Date }) {
  const { t } = useLocale();
  const [replied, setReplied] = useState(false);
  const pending = group.pending;
  return (
    <article className="focus-card">
      <Link href={'/applications/' + group.id}>
        {group.company} · {group.title}
      </Link>
      {group.items.map((item) => (
        <FocusItem key={item.id} item={item} now={now} />
      ))}
      {pending && (
        <div className="focus-reminders">
          <ReminderActions row={pending} />
          <button type="button" className="button" onClick={() => setReplied(true)}>
            {t('Record reply')}
          </button>
          {replied && (
            <ReplyDialog
              application={{
                id: group.id,
                revision: pending.revision,
                title: `${group.company} · ${group.title}`,
              }}
              onClose={() => setReplied(false)}
            />
          )}
        </div>
      )}
    </article>
  );
}
export function FocusPanel({
  pending = [],
  loading = false,
  failure = null,
  study,
}: {
  pending?: Reminder[];
  loading?: boolean;
  failure?: Error | null;
  study?: React.ReactNode;
} = {}) {
  const { t } = useLocale();
  const query = useQuery({
    queryKey: ['today'],
    queryFn: () => api<Schedule>('today'),
    refetchInterval: 60000,
  });
  const now = new Date();
  const cards = query.data ? groups(query.data, pending) : [];
  const busy = query.isPending || loading;
  const error = query.error ?? failure;
  return (
    <section className="panel focus-panel">
      <div className="section-title">
        <h2>{t('Your focus today')}</h2>
        {!!query.data?.drafts && !!cards.length && (
          <Link href="/applications?status=draft">
            {t('Saved and not sent yet: {count}', { count: query.data.drafts })}
          </Link>
        )}
      </div>
      <ErrorNotice error={error} />
      {busy && <p role="status">{t('Updating results…')}</p>}
      {study}
      {!busy && !error && !cards.length && !study && (
        <Empty title={t('Nothing needs attention here')}>
          {t('Actions with a date, interviews and applications without a reply appear here.')}{' '}
          <Link href={query.data?.drafts ? '/applications?status=draft' : '/applications'}>
            {t(query.data?.drafts ? 'Open saved vacancies' : 'Open applications')}
          </Link>
        </Empty>
      )}
      {!busy &&
        sections.map((heading, index) => {
          const rows = cards.filter((group) => priority(group, now) === index);
          return rows.length ? (
            <section key={heading} className="focus-section">
              <h3>
                {t(heading)} · {rows.length}
              </h3>
              <div className="focus-grid">
                {rows.map((group) => (
                  <FocusCard group={group} key={group.id} now={now} />
                ))}
              </div>
            </section>
          ) : null;
        })}
    </section>
  );
}
