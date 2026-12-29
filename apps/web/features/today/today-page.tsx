'use client';
import { useState } from 'react';
import { Reminders } from '../applications/reminders';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, BriefcaseBusiness, ChevronRight, Plus } from 'lucide-react';
import { api, type List, type Overview } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { Empty, ErrorNotice } from '../../components/ui';
import { ApplicationTable } from '../applications/application-table';
import { VacancyDialog } from '../applications/vacancy-dialog';
import { FocusPanel } from './focus-panel';
import './today.css';

export function TodayPage() {
  const { t, date } = useLocale();
  const [adding, setAdding] = useState(false);
  const overview = useQuery({
    queryKey: ['overview'],
    queryFn: () => api<Overview>('overview'),
  });
  const recent = useQuery({
    queryKey: ['applications', '', '', 1],
    queryFn: () => api<List>('applications?q=&status=&page=1'),
  });
  const count = (status: string) =>
    overview.data?.groups.find((group) => group.status === status)?._count._all ?? 0;
  return (
    <>
      <PageHeader title={t('Today')} subtitle={t('A clear view of your next opportunity.')}>
        <button className="button primary" onClick={() => setAdding(true)}>
          <Plus size={17} />
          {t('Save vacancy')}
        </button>
      </PageHeader>
      <FocusPanel />
      <Reminders />
      <ErrorNotice error={overview.error} />
      {overview.data && (
        <div className="stats-grid">
          {[
            {
              name: t('Saved vacancies'),
              value: overview.data.vacancies,
              note: t('Opportunities in your pipeline'),
            },
            {
              name: t('Applications sent'),
              value: overview.data.submitted,
              note: t('All recorded submissions'),
            },
            {
              name: t('In progress'),
              value: count('responded') + count('interview'),
              note: t('Conversations moving forward'),
            },
            {
              name: t('Offers'),
              value: count('offer') + count('accepted'),
              note: t('Your next chapter is getting closer'),
            },
          ].map((stat) => (
            <div className="stat-card" key={stat.name}>
              <span>{stat.name}</span>
              <strong>{stat.value}</strong>
              <small>{stat.note}</small>
            </div>
          ))}
        </div>
      )}
      <div className="today-grid">
        <section className="panel">
          <div className="section-title">
            <h2>{t('Next up')}</h2>
            <span className="muted">{t('Your upcoming actions')}</span>
          </div>
          {overview.isPending && <p role="status">{t('Updating results…')}</p>}
          {overview.data?.actions.map((action) => (
            <Link
              className="action-card"
              key={action.id}
              href={`/applications/${action.application!.id}`}
            >
              <span className="action-icon">
                <BriefcaseBusiness size={18} />
              </span>
              <span>
                <strong>{action.title}</strong>
                <small>
                  {action.application!.vacancy.company.name} · {action.application!.vacancy.title}
                </small>
              </span>
              <span className={new Date(action.dueAt) < new Date() ? 'overdue' : 'muted'}>
                {date(action.dueAt)}
              </span>
              <ChevronRight size={16} />
            </Link>
          ))}
          {overview.data && !overview.data.actions.length && (
            <Empty title={t('A little clarity goes a long way')}>
              {t('Add a next action to an application to keep follow-ups and interviews in view.')}
            </Empty>
          )}
        </section>
        <section className="panel journey-card">
          <h2>
            {t('A thoughtful search,')}
            <br />
            {t('one step at a time.')}
          </h2>
          <p>{t('Save a role. Prepare an application. Keep the conversation moving.')}</p>
          <Link className="button" href="/applications/vacancies">
            {t('Explore your vacancies')}
            <ArrowUpRight size={16} />
          </Link>
        </section>
      </div>
      <section className="panel">
        <div className="section-title">
          <h2>{t('Recent applications')}</h2>
          <Link href="/applications">{t('View all →')}</Link>
        </div>
        <ErrorNotice error={recent.error} />
        {recent.isPending && <p role="status">{t('Loading applications…')}</p>}
        {recent.data && <ApplicationTable data={recent.data.items.slice(0, 5)} />}
      </section>
      {adding && <VacancyDialog onClose={() => setAdding(false)} />}
    </>
  );
}
